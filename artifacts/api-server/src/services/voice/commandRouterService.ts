/**
 * Thin router: classify text → execute. Kept separate from the master service
 * so it's easy to unit-test routing in isolation from audit/persistence.
 */
import { classifyCommand, type ClassifiedCommand } from "./siriCommandService";
import { executeIntent, type ExecutionResult } from "./actionExecutionService";

export interface RoutedResult {
  classified: ClassifiedCommand;
  execution: ExecutionResult;
}

export async function routeCommand(userId: string, text: string): Promise<RoutedResult> {
  const classified = await classifyCommand(text);
  const execution = await executeIntent(userId, text, classified);
  return { classified, execution };
}
