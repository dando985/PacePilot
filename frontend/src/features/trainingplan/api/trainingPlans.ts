import {apiRequest} from '../../../shared/api/client.ts';

import type {CreateTrainingPlanRequest, GenerateTrainingPlanRequest, RenameTrainingPlanRequest, TrainingPlan,
UpdateTrainingPlanArchiveRequest} from '../types.ts';

export function getTrainingPlan(planId: string, signal: AbortSignal | null = null): Promise<TrainingPlan> {
    return apiRequest<TrainingPlan>(`/training-plans/${encodeURIComponent(planId)}`, {signal});
}

export function getTrainingPlans(athleteId: string, signal: AbortSignal | null = null): Promise<TrainingPlan[]> {
    return apiRequest<TrainingPlan[]>(`/athletes/${encodeURIComponent(athleteId)}/training-plans`, {signal});
}

export function createTrainingPlan(athleteId: string, request: CreateTrainingPlanRequest): Promise<TrainingPlan> {
    return apiRequest<TrainingPlan>(`/athletes/${encodeURIComponent(athleteId)}/training-plans`, {method: 'POST', body: request});
}

export function generateTrainingPlan(athleteId: string, request: GenerateTrainingPlanRequest): Promise<TrainingPlan> {
    return apiRequest<TrainingPlan>(`/athletes/${encodeURIComponent(athleteId)}/training-plans/generate`, {method: 'POST', body: request});
}

export function updateTrainingPlan(planId: string, request: CreateTrainingPlanRequest): Promise<TrainingPlan> {
    return apiRequest<TrainingPlan>(`/training-plans/${encodeURIComponent(planId)}`, {method: 'PUT', body: request});
}

export function renameTrainingPlan(planId: string, request: RenameTrainingPlanRequest): Promise<TrainingPlan> {
    return apiRequest<TrainingPlan>(`/training-plans/${encodeURIComponent(planId)}/name`, {method: 'PATCH', body: request});
}

export function setTrainingPlanArchived(planId: string, request: UpdateTrainingPlanArchiveRequest): Promise<TrainingPlan> {
    return apiRequest<TrainingPlan>(`/training-plans/${encodeURIComponent(planId)}/archived`, {method: 'PATCH', body: request});
}

export function deleteTrainingPlan(planId: string): Promise<void> {
    return apiRequest<void>(`/training-plans/${encodeURIComponent(planId)}`, {method: 'DELETE'});
}