import { Router, type IRouter } from "express";

const router: IRouter = Router();

router.get("/system/info", (_req, res) => {
  res.json({
    status: "ok",
    integrations: {
      googleCalendar: !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET,
      googleMail: !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET,
      openai: !!(process.env.OPENAI_API_KEY || process.env.REPLIT_AI_API_KEY),
      doordash: true, // DoorDash uses deep links — always available, no API key needed
    },
  });
});

export default router;
