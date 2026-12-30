import { SentenceHistory } from "../../components/SentenceHistory";
import { projectSentence } from "./projectSentence";

const FIELDS = { name: "Name", due_date: "Due", description: "Description" };

export const ProjectHistory = ({ projectId }: { projectId: string }) => <SentenceHistory column="project_id" id={projectId} fields={FIELDS} sentence={projectSentence} />;
