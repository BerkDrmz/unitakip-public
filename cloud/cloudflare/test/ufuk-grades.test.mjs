import test from "node:test";
import assert from "node:assert/strict";
import { gradeCards, gradeDetails } from "../ui/src/lib/peaks.js";
import { dashboard } from "../src/panel.js";
import { emptyState, makeItem } from "../src/core.js";
import { ensureSites, effectiveSites } from "../src/sites.js";

const exam = (label, value, status = "published") => ({
  id: label, platform: "ubys", title: label, course: "Ders", status,
  fields: { "Sınav Adı": label, "Sınav Notu": value },
});

test("course metadata supplies AKTS without displaying a registration row or hiding exam results", () => {
  const info = {id:"info", platform:"ubys", course:"Ders", status:"record", ects:4,
    fields:{"Ders Kodu":"ABC", "Ders Adı":"Ders"}};
  const rows = [info, {...info, id:"blank", fields:{}}, exam("Vize", "0"), exam("Final", "—", "pending"), exam("Bütünleme", "GR")];
  const copy = structuredClone(rows);
  const [card] = gradeCards(rows);
  assert.deepEqual(card.credits, [4]);
  assert.deepEqual(card.entries.map(e => e.display), ["0", "—", "Bekleniyor", "Girmedi (GR)"]);
  assert.deepEqual(gradeCards([info]), []);
  assert.deepEqual(rows, copy);
});

test("Mazeret follows Vize before Final without promoting an unpublished absence or losing other exam results", () => {
  const rows = [exam("Mazeret", "71"), exam("Bütünleme", "84"), exam("Yarıyıl Sonu", "Girmedi", "pending"), exam("Ara Sınav", "0")];
  const [course] = gradeCards(rows);
  assert.deepEqual(course.entries.map(e => e.label), ["Vize", "Mazeret", "Final", "Bütünleme"]);
  assert.deepEqual(course.entries.map(e => e.display), ["0", "71", "Bekleniyor", "84"]);
  assert.equal(course.entries[2].record, rows[2]);
  assert.equal(course.entries[2].record.status, "pending");
  for (const [raw, display] of [["76,50", "76,50"], ["GR", "Girmedi (GR)"]]) {
    const [updated] = gradeCards([rows[3], exam("Final", raw)]);
    assert.equal(updated.entries.length, 3);
    assert.equal(updated.entries[1].placeholder, true);
    assert.equal(updated.entries[2].display, display);
  }
  assert.equal(gradeCards([]).length, 0);
});

test("the source restriction omits saved non-ÜBYS grades, keeps other content and does not delete records", () => {
  const state = emptyState();
  const config = { gradeSource: "ubys", platforms: {} };
  for (const [name, base_url] of Object.entries({ school: "https://ubys.bartin.edu.tr", sanal: "https://sanalogrenme.bartin.edu.tr", ogreniyorum: "https://ogreniyorum.net" })) {
    config.platforms[name] = { type: name === "sanal" ? "moodle" : "webpages", display_name: name, base_url,
      token: "synthetic", pages: [{kind:"grade", url: base_url + "/grades"}, {kind:"announcement", url:base_url + "/news"}] };
    const records = [
      makeItem("a", "v", "grade", "Vize", { course: "Ders", fields: { Not: "70" } }),
      makeItem("b", "h", "assignment", "Ödev", { course: "Ders" }),
    ];
    state.platforms[name] = { items: Object.fromEntries(records.map(item => [item.id, {item}])) };
  }
  ensureSites(state, config);
  const { active } = effectiveSites(state, config);
  assert.equal(active.sanal.features.grades, false);
  assert.deepEqual(active.ogreniyorum.pages.map(p => p.kind), ["announcement"]);
  assert.deepEqual(active.school.pages.map(p => p.kind), ["grade","announcement"]);
  const view = dashboard(config, state);
  assert.deepEqual(view.grades.map(g=>g.platform), ["school"]);
  assert.equal(view.tasks.length, 3);
  assert.equal(view.sites.find(s=>s.id==="sanal").capabilities.grades.level, "none");
  assert.equal(dashboard({platforms:config.platforms}, state).grades.length, 3);
});

test("embedded ÜBYS makeup uses its own detail without leaking the class mean or changing the original result", () => {
  const v = exam("Vize", "GR");
  Object.assign(v.fields, {"İlan Tarihi":"12.12.2026", "Sınıf Ortalaması":"65", Mazeret:"72,50"});
  const records = [exam("Final", "—", "pending"), v];
  const copy = structuredClone(records);
  const [mid, makeup, final] = gradeCards(records)[0].entries;
  assert.deepEqual([mid, makeup, final].map(e=>[e.label,e.display]), [["Vize","Girmedi (GR)"],["Mazeret","72,50"],["Final","Bekleniyor"]]);
  assert.equal(gradeDetails(mid).fields["Sınıf Ortalaması"], undefined);
  assert.equal(gradeDetails(mid).fields.Mazeret, undefined);
  assert.deepEqual(gradeDetails(makeup).fields, {"Sınav Adı":"Mazeret","Sınav Notu":"72,50"});
  assert.deepEqual(records, copy);
});

test("unpublished makeup, confirmed zero, and separate records are distinct, never double-counted", () => {
  const v = exam("Vize", "—");
  Object.assign(v.fields, {Mazeret:"0", "İlan Tarihi":"—"});
  const rows = (...others) => gradeCards([v,...others])[0].entries.filter(e=>e.label==="Mazeret");
  assert.deepEqual(rows().map(e=>e.display), ["—"]);
  v.fields["İlan Tarihi"] = "12.12.2026";
  assert.deepEqual(rows().map(e=>e.display), ["0"]);
  assert.deepEqual(rows(exam("Mazeret","—","pending")).map(e=>e.display), ["0"]);
  assert.deepEqual(rows(exam("Mazeret","80")).map(e=>e.display), ["80"]);
  v.fields.Mazeret = "";
  assert.deepEqual(rows(exam("Mazeret","—","pending")).map(e=>e.display), ["Bekleniyor"]);
  assert.equal(gradeCards([{...v,platform:"sanal"}])[0].entries.length, 1);
});
