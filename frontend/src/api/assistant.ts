import {apiRequest} from '../shared/api/client.ts';

import type {AskTrainingAssistantRequest, TrainingAnswer} from '../features/assistant/types';

export function askTrainingAssistant(request: AskTrainingAssistantRequest, signal: AbortSignal | null = null): Promise<TrainingAnswer> {
    return apiRequest<TrainingAnswer>('/assistant/ask', {method: 'POST', body: request, signal,});
}