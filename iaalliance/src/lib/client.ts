/** Browser/API client. Tokens stay in memory; no database credentials belong in frontend code. */
export function createIaaClient(
  baseUrl = "/api/v1",
  getAccessToken?: () => Promise<string | undefined>,
) {
  let sessionToken: string | undefined;
  const client = {
    async request<T>(
      path: string,
      options: { method?: string; body?: unknown; planningToken?: string } = {},
    ): Promise<T> {
      const token = (await getAccessToken?.()) ?? sessionToken;
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = "Bearer " + token;
      if (options.planningToken)
        headers["X-Planning-Token"] = options.planningToken;
      if (options.body !== undefined)
        headers["Content-Type"] = "application/json";
      const res = await fetch(baseUrl + "/" + path.replace(/^\//, ""), {
        method: options.method ?? "GET",
        headers,
        credentials: "same-origin",
        body:
          options.body === undefined ? undefined : JSON.stringify(options.body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? "Request failed");
      return data as T;
    },
    async login(email: string, password: string) {
      const result = await client.request<{
        data: {
          accessToken: string;
          expiresAt: string;
          user: { id: string; email: string; displayName: string };
        };
      }>("auth/login", { method: "POST", body: { email, password } });
      sessionToken = result.data.accessToken;
      return result.data.user;
    },
    async logout() {
      try {
        return await client.request("auth/logout", { method: "POST" });
      } finally {
        sessionToken = undefined;
      }
    },
    async refresh() {
      const result = await client.request<{
        data: { accessToken: string; expiresAt: string };
      }>("auth/refresh", { method: "POST" });
      sessionToken = result.data.accessToken;
      return result.data;
    },
    async profile() {
      return client.request("auth/profile");
    },
    async upload(file: File) {
      const token = (await getAccessToken?.()) ?? sessionToken;
      const res = await fetch(baseUrl + "/files", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          ...(token ? { Authorization: "Bearer " + token } : {}),
          "Content-Type": file.type,
          "X-File-Name": file.name,
        },
        body: file,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message ?? "Upload failed");
      return data;
    },
  };
  return client;
}
