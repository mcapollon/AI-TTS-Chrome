import type { WorkerRequest, WorkerResponse } from '../core/types'

export async function ask(req: WorkerRequest): Promise<WorkerResponse> {
  return chrome.runtime.sendMessage(req) as Promise<WorkerResponse>
}
