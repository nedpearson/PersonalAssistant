import { Router, type IRouter } from "express";

const router: IRouter = Router();

function flag(...vars: string[]): boolean {
  return vars.every((v) => Boolean(process.env[v] && process.env[v]!.length > 0));
}

router.get("/system/info", (_req, res) => {
  res.json({
    name: "LifeFlow AI",
    version: "0.1.0",
    environment: process.env["NODE_ENV"] ?? "development",
    integrations: {
      database: flag("DATABASE_URL"),
      google: flag("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"),
      ai: flag("AI_API_KEY"),
      doordash: flag("DOORDASH_CLIENT_ID", "DOORDASH_CLIENT_SECRET"),
    },
  });
});

export default router;
