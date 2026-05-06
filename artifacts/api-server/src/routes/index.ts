import { Router, type IRouter } from "express";
import healthRouter from "./health";
import systemRouter from "./system";
import authRouter from "./auth";
import devicesRouter from "./devices";
import usersRouter from "./users";
import calendarRouter from "./calendar";
import emailRouter from "./email";
import openaiRouter from "./openai/index";
import tasksRouter from "./tasks";
import notesRouter from "./notes";
import remindersRouter from "./reminders";
import groceryRouter from "./grocery";
import doordashRouter from "./doordash";
import voiceRouter from "./voice";
import commandsRouter from "./commands";
import alarmsRouter from "./alarms";

const router: IRouter = Router();

router.use(healthRouter);
router.use(systemRouter);
router.use(authRouter);
router.use(devicesRouter);
router.use(usersRouter);
router.use(calendarRouter);
router.use(emailRouter);
router.use(openaiRouter);
router.use(tasksRouter);
router.use(notesRouter);
router.use(remindersRouter);
router.use(groceryRouter);
router.use(doordashRouter);
router.use(voiceRouter);
router.use(commandsRouter);
router.use(alarmsRouter);

export default router;
