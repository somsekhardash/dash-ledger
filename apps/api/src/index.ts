import { ApolloServer } from "@apollo/server";
import { expressMiddleware } from "@apollo/server/express4";
import cors from "cors";
import express from "express";

const typeDefs = /* GraphQL */ `
  type Query {
    health: String!
  }
`;

const resolvers = {
  Query: {
    health: () => "ok",
  },
};

async function main() {
  const app = express();
  const port = Number(process.env.PORT ?? 4000);
  const origins = (process.env.CORS_ORIGINS ?? "http://localhost:5173")
    .split(",")
    .map((o) => o.trim());

  const server = new ApolloServer({ typeDefs, resolvers });
  await server.start();

  // Plain HTTP health check (used by Railway and uptime monitors)
  app.get("/healthz", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use("/graphql", cors({ origin: origins }), express.json(), expressMiddleware(server));

  app.listen(port, () => {
    console.log(`API ready on port ${port} (GraphQL at /graphql)`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
