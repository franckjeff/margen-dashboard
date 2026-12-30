import { SentenceHistory } from "../../components/SentenceHistory";
import { taskSentences } from "./taskSentences";

const FIELDS = { title: "Title", due_date: "Due", order: "Order", project: "Project", description: "Description" };

export const TaskHistory = ({ taskId }: { taskId: string }) => <SentenceHistory column="task_id" id={taskId} fields={FIELDS} sentence={taskSentences} />;
