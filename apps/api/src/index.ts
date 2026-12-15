import { ApolloServer } from "@apollo/server";
import { expressMiddleware } from "@apollo/server/express4";
import cors from "cors";
import express from "express";
import { verifyToken } from "./auth.js";
import { resolvers, type Context } from "./resolvers.js";
import { typeDefs } from "./schema.js";
import { ensureUser } from "./services.js";

async function main() {
  const app = express();
  const port = Number(process.env.PORT ?? 4000);
  const origins = (process.env.CORS_ORIGINS ?? "http://localhost:5173").split(",").map((o) => o.trim());

  const server = new ApolloServer<Context>({ typeDefs, resolvers, includeStacktraceInErrorResponses: process.env.NODE_ENV === "development" });
  await server.start();

  // Plain HTTP health check (used by Railway and uptime monitors)
  app.get("/healthz", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use(
    "/graphql",
    cors({ origin: origins }),
    express.json(),
    expressMiddleware(server, {
      context: async ({ req }): Promise<Context> => {
        const header = req.headers.authorization ?? "";
        const token = header.startsWith("Bearer ") ? header.slice(7) : "";
        if (!token) return { user: null };
        try {
          const user = await verifyToken(token);
          await ensureUser(user.id, user.email); // first sign-in creates the user row
          return { user };
        } catch {
          return { user: null }; // invalid or expired token: protected fields answer UNAUTHENTICATED
        }
      },
    }),
  );

  app.listen(port, () => {
    console.log(`API ready on port ${port} (GraphQL at /graphql)`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
