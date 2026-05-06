import { Router, type IRouter } from "express";
import healthRouter from "./health";
import systemRouter from "./system";
import authRouter from "./auth";
import devicesRouter from "./devices";
import usersRouter from "./users";
import calendarRouter from "./calendar";
import emailRouter from "./email";
import openaiRouter from "./openai/index";

const router: IRouter = Router();

router.use(healthRouter);
router.use(systemRouter);
router.use(authRouter);
router.use(devicesRouter);
router.use(usersRouter);
router.use(calendarRouter);
router.use(emailRouter);
router.use(openaiRouter);

export default router;
