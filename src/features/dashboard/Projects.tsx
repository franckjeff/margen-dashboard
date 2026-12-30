import { Link } from "react-router";
import { useSignedIn } from "../../auth/AuthProvider";
import { loadingState } from "../../components/ui";
import { useProjects, useTasks, type Project } from "../../data/queries";
import { formatDay, plural } from "../../lib/format";
import { byDueDate, dueSoon, isOpenProject, managesProject, projectProgress } from "../projects/projects";
import { DashSection, Group } from "./Section";

// The open projects the user owns or helps manage, due soonest first, each with how much is done. Then the others they
// see that are late or due within 3 days (for admins, everyone's), and the Private (Admins only) ones apart.
export function DashboardProjects() {
  const { role, userId } = useSignedIn();
  const projects = useProjects();
  const tasks = useTasks();
  const waiting = loadingState([projects, tasks]);
  const open = byDueDate((projects.data ?? []).filter(isOpenProject));
  // Admins manage every project: theirs are the ones they own or are a Delegate Admin of.
  const mine = open.filter((p) => (role === "admin" ? p.owner_id === userId || p.delegates.some((d) => d.user_id === userId) : managesProject(p, role, userId)));
  const others = open.filter((p) => !mine.includes(p) && dueSoon(p));
  const shared = (list: Project[]) => list.filter((p) => !p.admins_only);
  const groups: [string, Project[]][] = [
    ["Yours", shared(mine)],
    ["Due soon", shared(others)],
    ["Private projects", [...mine, ...others].filter((p) => p.admins_only)],
  ];
  const row = (p: Project) => {
    const own = (tasks.data ?? []).filter((t) => t.project_id === p.id);
    const { done } = projectProgress(own);
    return (
      <li key={p.id} className="dash-row dash-project">
        <div>
          <Link to={`/projects/${p.id}`}>{p.name}</Link>
          <span className="muted small">{own.length ? `${done} of ${own.length} done` : "No tasks yet"}</span>
        </div>
        <span className="dash-meter" aria-hidden="true">
          <span style={{ width: `${own.length ? (100 * done) / own.length : 0}%` }} />
        </span>
        {p.due_date && <p className={dueSoon(p) ? "small warn-text" : "small muted"}>Due {formatDay(p.due_date)}</p>}
      </li>
    );
  };
  return (
    <DashSection title="Your projects" side={<Link to="/projects">All projects</Link>}>
      {waiting ??
        (groups.some(([, list]) => list.length) ? (
          groups.map(([title, list]) => list.length > 0 && <Group key={title} title={title} items={list} first={4} noun="project" row={row} />)
        ) : (
          <p className="empty">No open projects of yours{open.length > 0 && `. ${plural(open.length, "other is", "others are")} on Projects`}.</p>
        ))}
    </DashSection>
  );
}
