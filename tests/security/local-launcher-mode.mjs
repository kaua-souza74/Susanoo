export function parseLocalLauncherMode(args) {
  if (args.length === 0) return "app-only";
  if (args.length === 1 && args[0] === "--run-http-tests") return "http-tests";
  throw new Error("Unsupported local launcher argument");
}
