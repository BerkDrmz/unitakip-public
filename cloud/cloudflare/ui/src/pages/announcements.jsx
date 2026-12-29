import { Ground } from "../ufuk/ground.jsx";
import { ExamNotices } from "./deadlines.jsx";

/** Teslimler ve Duyurular tek ekrandır. Altında yalnızca senden seçim bekleyen sınav kaydı varsa o durur. */
export function AnnouncementsPage({ data, onRetake, retakeBusy }) {
  if (!data.retakeChoices?.length && !data.unreadExamPrograms?.length) return null;
  return <Ground><ExamNotices retakeChoices={data.retakeChoices} unreadExamPrograms={data.unreadExamPrograms} onRetake={onRetake} retakeBusy={retakeBusy} /></Ground>;
}
