// Module IDs in the client API and shared module list always use forward slashes.
export const modulePath = path => path.replaceAll("\\", "/");
