import { POST as directScene } from './direct-scene.js';

/**
 * Unified brain: chat turns now route directly through the visual director
 * so asking "teach me calculus" or "explain mitosis" updates the Living Stage
 * instead of freezing the previous equation on screen.
 */
export async function POST(req: Request): Promise<Response> {
  return directScene(req);
}
