import { getResolvedPDFJS } from 'unpdf';

const COURSE = /^([A-ZÇĞİÖŞÜ]{2,6})\s*(\d{3,4})\s*[-–.:]?\s*(.*)$/u;
const DATE = /^(\d{1,2})[./](\d{1,2})[./](20\d{2})$/;
const SLOT = /^([01]?\d|2[0-3])[:.]([0-5]\d)\s*[-–]\s*([01]?\d|2[0-3])[:.]([0-5]\d)$/;
const ROOM = /^(?:(?:[A-ZÇĞİÖŞÜ]?\d{2,3})(?:\s*[-–,/+]\s*[A-ZÇĞİÖŞÜ]?\d{2,3})*(?:\s*(?:No'lu\s+)?(?:Derslik|Lab\.?))?|(?:[A-ZÇĞİÖŞÜ]\d{1,3}\s+)?(?:Bilg\.?\s*Lab\.?|Laboratuvar|Amfi(?:\s+[A-Z0-9]+)?))$/iu;
const rounded = box => box.map(value => Math.round(value * 10) / 10);
const includes = (box, x, y) => x >= box[0] - .3 && x <= box[2] + .3 && y >= box[1] - .3 && y <= box[3] + .3;

// BTBS's portrait PDF uses separate table cells for the date, hour and class room.
export function readBtbsGrid(textItems, rectangles) {
  const boxes = [...new Map(rectangles.map(rounded).map(box => [box.join(','), box])).values()];
  const entries = textItems.filter(item => item.str?.trim() && item.transform?.length === 6).map(item => {
    const [a, b, , , x, y] = item.transform;
    return { text: item.str.trim().normalize('NFC'), x, y, center: x + item.width / 2,
      vertical: Math.abs(b) > Math.abs(a), centerY: y + (Math.abs(b) > Math.abs(a) ? Math.sign(b) * item.width / 2 : 0) };
  });
  const heading = entries.find(entry => /^SAAT$/iu.test(entry.text) && !entry.vertical);
  if (!heading) return landscapeRows(entries, boxes);
  const roomColumns = entries.filter(entry => /^Derslik$/iu.test(entry.text) && Math.abs(entry.y - heading.y) < 4).sort((a, b) => a.x - b.x);
  const times = entries.filter(entry => SLOT.test(entry.text) && Math.abs(entry.center - heading.center) < 15).flatMap(entry => {
    const box = boxes.filter(box => includes(box, entry.center, entry.y) && box[2] - box[0] >= 14 && box[2] - box[0] < 50 &&
      box[3] - box[1] >= 6 && box[3] - box[1] < 66)
      .sort((a, b) => (a[3] - a[1]) - (b[3] - b[1]))[0];
    return box ? [{ box, value: SLOT.exec(entry.text).slice(1).map(Number) }] : [];
  });
  const dates = entries.filter(entry => DATE.test(entry.text) && entry.x < heading.x).flatMap(entry => {
    const x = entry.vertical ? entry.x - 1 : entry.x;
    const box = boxes.filter(box => includes(box, x, entry.centerY) && box[2] < heading.center + 2 &&
      box[2] - box[0] >= 12 && box[3] - box[1] >= 14).sort((a, b) => (b[3] - b[1]) - (a[3] - a[1]))[0];
    return box ? [{ box, value: DATE.exec(entry.text).slice(1).map(Number) }] : [];
  });
  if (!roomColumns.length || !times.length || !dates.length) return [];
  const rows = [];
  for (const entry of entries) {
    const course = COURSE.exec(entry.text);
    const column = roomColumns.find(room => room.x > entry.x);
    if (!course || !column || entry.x <= heading.x) continue;
    const matchingTimes = times.filter(({ box }) => entry.y > box[1] && entry.y < box[3]);
    if (matchingTimes.length !== 1) continue;
    const { box: timeBox, value: time } = matchingTimes[0];
    const scheduleDays = dates.filter(({ box }) => includes(box, (box[0] + box[2]) / 2, (timeBox[1] + timeBox[3]) / 2));
    if (scheduleDays.length !== 1) continue;
    const matchingRooms = [...new Set(entries.filter(room => Math.abs(room.center - column.center) <= 16 &&
      room.y > timeBox[1] && room.y < timeBox[3] && ROOM.test(room.text)).map(room => room.text))];
    if (matchingRooms.length !== 1) continue;
    rows.push({ code: course[1] + course[2], date: scheduleDays[0].value, time, room: matchingRooms[0] });
  }
  return rows;
}

// The landscape timetable has days across the top and 15-minute intervals down the left.
// A course block can share its time with another block on the same day.
function landscapeRows(entries, boxes) {
  const months = 'oca şub mar nis may haz tem ağu eyl eki kas ara'.split(' ');
  const days = [], slots = [], rows = new Map();
  for (const e of entries) {
    const date = /^(\d{1,2})\s+(\p{L}{3,})\.?\s+(20\d\d)\b/u.exec(e.text);
    if (date) {
      const month = months.indexOf(date[2].toLocaleLowerCase('tr').slice(0, 3)) + 1;
      const cell = boxes.filter(b => includes(b, e.center, e.y) && b[2] - b[0] >= 60 && b[3] - b[1] < 30);
      if (month && cell.length === 1) days.push({ box: cell[0], date: [+date[1], month, +date[3]] });
    }
    const slot = SLOT.exec(e.text);
    if (slot) slots.push({ ...e, time: slot.slice(1).map(Number) });
  }
  if (!days.length || !slots.length) return [];
  days.sort((a, b) => a.box[0] - b.box[0]);
  slots.sort((a, b) => b.y - a.y);
  for (const b of boxes) {
    if (b[2] - b[0] < 35 || b[3] - b[1] < 12) continue;
    const day = days.filter(({ box }) => b[0] >= box[0] && b[2] <= box[2] && b[3] < box[1]);
    if (day.length !== 1) continue;
    const cells = entries.filter(e => includes(b, e.center, e.y));
    const codes = cells.map(e => COURSE.exec(e.text)).filter(Boolean);
    const rooms = cells.filter(e => ROOM.test(e.text) || /^ofis$/iu.test(e.text));
    if (codes.length !== 1 || rooms.length !== 1) continue;
    const times = slots.filter(s => s.center < days[0].box[0] && s.y > b[1] && s.y < b[3]).map(s => s.time);
    if (!times.length || times.some(([h, m, h2, m2], i) => (h2 - h) * 60 + m2 - m !== 15 ||
        (i && (times[i - 1][2] !== h || times[i - 1][3] !== m)))) continue;
    const time = [...times[0].slice(0, 2), ...times.at(-1).slice(2)];
    const row = { code: codes[0][1] + codes[0][2], date: day[0].date, time, room: rooms[0].text };
    rows.set(JSON.stringify(row), row);
  }
  return [...rows.values()];
}

// PDF paths use local coordinates. Text positions already include scale and translation.
function pageBoxes(OPS, fnArray, argsArray) {
  const boxes = [], stack = [];
  let matrix = [1, 1, 0, 0];
  for (let i = 0; i < fnArray.length; i++) {
    const op = fnArray[i], args = argsArray[i];
    const [sx, sy, x, y] = matrix;
    if (op === OPS.save) stack.push(matrix);
    if (op === OPS.restore) {
      if (!stack.length) return [];
      matrix = stack.pop();
    }
    if (op === OPS.transform) {
      const [a, b, c, d, e, f] = args;
      if (b || c || !a || !d) return []; // Rotated or skewed grids are not supported.
      matrix = [sx * a, sy * d, x + sx * e, y + sy * f];
    }
    if (op === OPS.constructPath && args?.[2]?.length === 4) {
      const [left, bottom, right, top] = args[2];
      const x1 = x + sx * left, x2 = x + sx * right;
      const y1 = y + sy * bottom, y2 = y + sy * top;
      boxes.push([Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]);
    }
  }
  return boxes;
}

export async function readBtbsPdf(document) {
  if (document.numPages > 6) return [];
  const { OPS } = await getResolvedPDFJS();
  const rows = [];
  for (let n = 1; n <= document.numPages; n++) {
    const page = await document.getPage(n);
    const { items } = await page.getTextContent();
    const { fnArray, argsArray } = await page.getOperatorList();
    if (items.length > 2500 || fnArray.length > 16000) continue;
    const rectangles = pageBoxes(OPS, fnArray, argsArray);
    rows.push(...readBtbsGrid(items, rectangles));
  }
  return rows;
}
