import { POST as directScene } from './direct-scene.js';

/** Unified brain: chat turns route through the visual director. */
export async function POST(req: Request): Promise<Response> {
  return directScene(req);
}
