import {buildCustomTrainingPlanRequest, convertCustomWorkoutDistances, createCustomWorkoutDrafts, CustomPlanValidationError} from './customTrainingPlan.ts';

import type {CustomPlanDetails, CustomWorkoutDraft} from './customTrainingPlan.ts';

import type {CreateTrainingPlanRequest, TrainingPlan} from '../types.ts';

import type {WorkoutLog} from '../../workoutlog/types.ts';

export interface TrainingPlanEditorState {
    details: CustomPlanDetails;
    drafts: CustomWorkoutDraft[];
}

export function createTrainingPlanEditState(plan: TrainingPlan): TrainingPlanEditorState {
    const details: CustomPlanDetails = {
        name: plan.name,
        startDate: plan.startDate,
        endDate: plan.endDate,
        goalType: plan.goal.type,
        targetDate: plan.goal.targetDate,
        targetTimeMinutes: plan.goal.targetTimeMinutes === null ? '' : String(plan.goal.targetTimeMinutes),
        availableTrainingDaysPerWeek: String(plan.availableTrainingDaysPerWeek),
        distanceUnit: plan.distanceUnit,
    };

    const workouts = plan.weeks.flatMap(
        week => week.workouts,
    );

    const byDate = new Map(
        workouts.map(workout => [workout.scheduledDate, workout]),
    );

    if (byDate.size !== workouts.length) {
        throw new CustomPlanValidationError(
            'This editor supports one workout per date. This plan has multiple workouts on the same date.',
            );
    }

    const drafts = createCustomWorkoutDrafts(details).map(empty => {
        const workout = byDate.get(empty.scheduledDate);

        if (workout === undefined) {
            return empty;
        }

        const draft: CustomWorkoutDraft = {
            scheduledDate: workout.scheduledDate,
            type: workout.type,
            title: workout.title,
            targetDistance: workout.targetDistance === null ? '' : String(workout.targetDistance),
            targetDurationMinutes: workout.targetDurationMinutes === null ? '' : String(workout.targetDurationMinutes),
            instructions: workout.instructions,
        };

        if (workout.distanceUnit === null) {
            return draft;
        }

        return convertCustomWorkoutDistances([draft], workout.distanceUnit, plan.distanceUnit)[0];});

    return {
        details,
        drafts,
    };
}

export function buildTrainingPlanUpdateRequest(plan: TrainingPlan, details: CustomPlanDetails,
                                               drafts: CustomWorkoutDraft[], logs: WorkoutLog[] = []
                                               ): CreateTrainingPlanRequest {
    const request = buildCustomTrainingPlanRequest(details, drafts);

    const dates = new Set(request.weeks.flatMap(week =>
                week.workouts.map(workout => workout.scheduledDate),
            )
    );

    const originals = plan.weeks.flatMap(week => week.workouts);

    const loggedIds = new Set(
        logs.filter(log => log.athleteProfileId === plan.athleteProfileId,).map(log => log.plannedWorkoutId)
    );

    const removed = originals.find(workout => !dates.has(workout.scheduledDate) && loggedIds.has(workout.id));

    if (removed !== undefined) {
        throw new CustomPlanValidationError('Keep ${removed.scheduledDate} in the plan. Its workout already has a completion log.');
    }

    const originalByDate = new Map(originals.map(workout => [workout.scheduledDate, workout])
    );

    return {
        ...request,
        weeks: request.weeks.map(week => ({
            ...week,
            workouts: week.workouts.map(workout => {
                const original = originalByDate.get(workout.scheduledDate);

                if (workout.type !== 'REST' || original?.type !== 'REST') {
                    return workout;
                }

                // Preserve existing rest-day details when its type
                // remains REST.
                return {
                    scheduledDate: workout.scheduledDate,
                    type: original.type,
                    title: original.title,
                    targetDistance: original.targetDistance,
                    distanceUnit: original.distanceUnit,
                    targetDurationMinutes:
                    original.targetDurationMinutes,
                    instructions: original.instructions,
                };
            }),
        })),
    };
}