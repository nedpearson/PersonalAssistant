import { Router, type IRouter } from "express";

const router: IRouter = Router();

router.get("/system/info", (_req, res) => {
  res.json({ status: "ok" });
});

export default router;
