import { useProfile } from "./lib/profile";
import { adminKeyFromPath, getFlash, isAdminAccessPath, roomCodeFromPath, usePath } from "./lib/router";
import { AdminPage } from "./screens/Admin";
import { Home } from "./screens/Home";
import { RoomPage } from "./screens/Room";

export function App() {
  const path = usePath();
  const [profile, setProfile] = useProfile();
  const adminAccess = isAdminAccessPath(path);
  const adminKey = adminKeyFromPath(path);
  const code = roomCodeFromPath(path);
  const flash = getFlash();

  if (adminAccess || adminKey) return <AdminPage key={adminKey ?? "access"} adminKey={adminKey} />;
  if (code) return <RoomPage key={code} code={code} profile={profile} onProfileChange={setProfile} />;
  return <Home key={`${path}:${flash ?? ""}`} profile={profile} onProfileChange={setProfile} flash={flash} />;
}
