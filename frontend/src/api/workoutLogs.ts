import {apiRequest} from '../shared/api/client.ts';

import type {CreateWorkoutLogRequest, WorkoutLog, UpdateWorkoutLogRequest} from '../features/workoutlog/types';

export function getWorkoutLog(logId: string, signal: AbortSignal | null = null): Promise<WorkoutLog> {
    return apiRequest<WorkoutLog>(`/workout-logs/${encodeURIComponent(logId)}`, {signal});
}

export function getWorkoutLogs(athleteId: string, signal: AbortSignal | null = null): Promise<WorkoutLog[]> {
    return apiRequest<WorkoutLog[]>(`/athletes/${encodeURIComponent(athleteId)}/workout-logs`, {signal});
}

export function createWorkoutLog(planId: string, workoutId: string, request: CreateWorkoutLogRequest): Promise<WorkoutLog> {
    return apiRequest<WorkoutLog>(`/training-plans/${encodeURIComponent(planId)}/workouts/${encodeURIComponent(workoutId)}/logs`, {method: 'POST', body: request});
}

export function updateWorkoutLog(logId: string, request: UpdateWorkoutLogRequest): Promise<WorkoutLog> {
    return apiRequest<WorkoutLog>(`/workout-logs/${encodeURIComponent(logId)}`, {method: 'PUT', body: request});
}

export function deleteWorkoutLog(logId: string): Promise<void> {
    return apiRequest<void>(`/workout-logs/${encodeURIComponent(logId)}`, {method: 'DELETE'});
}