import { Navigate } from "react-router";
import { Missing, QueryGate } from "../../components/ui";
import { useProjects, useTasks } from "../../data/queries";
import { AddTask } from "./TaskForm";
import { TaskLists } from "./TaskLists";
import { TaskPage } from "./TaskPage";
import { useAddsTasks, useManagesTask } from "./taskRights";
import { taskPath } from "./tasks";

// Tasks, Asana style: admins give tasks to each other and to factory, Marketing and Designer users, and Marketing users
// give tasks in the projects they manage. It opens on My tasks, the signed-in user's own, grouped by when
// they're due or by project; All tasks lists every one they can see. Anyone else only sees and works on their own: they change the status and add
// notes, nothing else (the database enforces it).

export function TasksPage({ id, editing = false }: { id?: string; editing?: boolean }) {
  const tasks = useTasks();
  const projects = useProjects();
  const manages = useManagesTask();
  const addsTasks = useAddsTasks();

  if (id && id !== "new") {
    return (
      <QueryGate queries={[tasks, projects]}>
        {() => {
          // #/tasks/42 by its number; an old #/tasks/<id> link moves to that.
          const byNumber = /^\d+$/.test(id);
          const task = tasks.data!.find((t) => (byNumber ? String(t.number) === id : t.id === id));
          if (!task) return <Missing back="/tasks" backLabel="Tasks" what="task" />;
          if (!byNumber) return <Navigate to={`${taskPath(task)}${editing ? "/edit" : ""}`} replace />;
          return <TaskPage task={task} editing={editing && manages(task)} />;
        }}
      </QueryGate>
    );
  }
  return (
    <>
      {id === "new" && addsTasks && <AddTask />}
      <TaskLists />
    </>
  );
}
