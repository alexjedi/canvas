export const projectId = /^\/p\/([A-Za-z0-9_-]+)\/?$/.exec(location.pathname)?.[1] ?? "";

export const projectPath = (id: string) => `/p/${id}`;
