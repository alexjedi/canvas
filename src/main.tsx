import { projectId } from "./route";
import "./styles.css";

if (projectId) void import("./ui/openEditor").then((entry) => entry.openEditor(projectId));
else void import("./ui/dashboard/openDashboard").then((entry) => entry.openDashboard());
