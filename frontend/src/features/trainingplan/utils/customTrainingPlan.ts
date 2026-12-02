import type {CreatePlannedWorkoutRequest, CreateTrainingPlanRequest, GoalType, WorkoutType} from '../types.ts';

import type {DistanceUnit} from '../../../shared/types/units.ts';

const DAY_MILLISECONDS = 24 * 60 * 60 * 1000;
const MAX_NUMBER_WEEKS = 26;
export const MAX_CUSTOM_PLAN_DAYS = MAX_NUMBER_WEEKS * 7;
export const MAX_TARGET_MINUTES = 2_147_483_647;

export interface CustomPlanDetails {
    name: string;
    startDate: string;
    endDate: string;
    goalType: GoalType;
    targetDate: string;
    targetTimeMinutes: string;
    availableTrainingDaysPerWeek: string;
    distanceUnit: DistanceUnit;
}

export interface CustomWorkoutDraft {
    scheduledDate: string;
    type: WorkoutType;
    title: string;
    targetDistance: string;
    targetDurationMinutes: string;
    instructions: string;
}

export class CustomPlanValidationError extends Error {
    readonly weekIndex: number | undefined;

    constructor(message: string, weekIndex?: number) {
        super(message);
        this.name = 'CustomPlanValidationError';
        this.weekIndex = weekIndex;
    }
}

function parseDate(value: string): number {
    const timestamp = Date.parse(`${value}T00:00:00Z`);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
        throw new CustomPlanValidationError('Enter valid plan and goal dates.',);
    }

    return timestamp;
}

function planDates(details: CustomPlanDetails): string[] {
    const start = parseDate(details.startDate);
    const end = parseDate(details.endDate);
    const dayCount = (end - start) / DAY_MILLISECONDS + 1;

    if (dayCount < 1 || dayCount > MAX_CUSTOM_PLAN_DAYS) {
        throw new CustomPlanValidationError(`Choose a plan period of 1 to ${MAX_CUSTOM_PLAN_DAYS} days (${MAX_NUMBER_WEEKS} weeks), including both dates.`,);
    }

    return Array.from(
        {length: dayCount},
        (_, index) => new Date(start + index * DAY_MILLISECONDS).toISOString().slice(0, 10)
    );
}

function optionalMinutes(value: string, label: string, weekIndex?: number): number | null {
    if (value.trim() === '') {
        return null;
    }

    const number = Number(value);

    if (!Number.isInteger(number) || number < 1 || number > MAX_TARGET_MINUTES) {
        throw new CustomPlanValidationError(`${label} must be a positive whole number within the supported range.`, weekIndex);
    }

    return number;
}

function validatedDetails(details: CustomPlanDetails): Omit<CreateTrainingPlanRequest, 'weeks'> {
    const name = details.name.trim();

    if (name === '') {
        throw new CustomPlanValidationError('Enter a plan name.');
    }

    planDates(details);

    if (parseDate(details.targetDate) < parseDate(details.startDate)) {
        throw new CustomPlanValidationError('The goal target date must be on or after the plan start date.',);
    }

    const availableDays = Number(details.availableTrainingDaysPerWeek);

    if (!Number.isInteger(availableDays) || availableDays < 1 || availableDays > 7) {
        throw new CustomPlanValidationError('Available training days must be a whole number from 1 to 7.',);
    }

    return {
        name,
        startDate: details.startDate,
        endDate: details.endDate,
        goal: {
            type: details.goalType,
            targetDate: details.targetDate,
            targetTimeMinutes: optionalMinutes(details.targetTimeMinutes, 'Target finish time',),
        },
        availableTrainingDaysPerWeek: availableDays,
        distanceUnit: details.distanceUnit,
    };
}

export function createCustomWorkoutDrafts(details: CustomPlanDetails, existing: CustomWorkoutDraft[] = [],): CustomWorkoutDraft[] {
    validatedDetails(details);

    const existingByDate = new Map(
        existing.map(workout => [workout.scheduledDate, workout]),
    );

    return planDates(details).map(
        (scheduledDate): CustomWorkoutDraft =>
            existingByDate.get(scheduledDate) ?? {
                scheduledDate,
                type: 'REST',
                title: '',
                targetDistance: '',
                targetDurationMinutes: '',
                instructions: '',
            },
    );
}

export function convertCustomWorkoutDistances(drafts: CustomWorkoutDraft[], from: DistanceUnit, to: DistanceUnit): CustomWorkoutDraft[] {
    if (from === to) {
        return drafts;
    }

    const factor = from === 'MILES' ? 1.609344 : 1 / 1.609344;

    return drafts.map(draft => {
        const distance = Number(draft.targetDistance);

        if (draft.targetDistance.trim() === '' || !Number.isFinite(distance) || distance <= 0) {
            return draft;
        }

        return {
            ...draft,
            targetDistance: String(Number((distance * factor).toPrecision(12)))
        };
    });
}

export function buildCustomTrainingPlanRequest(details: CustomPlanDetails, drafts: CustomWorkoutDraft[]): CreateTrainingPlanRequest {
    const metadata = validatedDetails(details);
    const dates = planDates(details);

    const byDate = new Map(drafts.map(workout => [workout.scheduledDate, workout]),);

    if (drafts.length !== dates.length || byDate.size !== dates.length || dates.some(date => !byDate.has(date))) {
        throw new CustomPlanValidationError('Update the workout schedule to match the plan dates.',);
    }

    const weeks: CreateTrainingPlanRequest['weeks'] = [];

    for (let offset = 0; offset < dates.length; offset += 7) {
        const weekIndex = offset / 7;

        const workouts = dates
            .slice(offset, offset + 7)
            .map((date): CreatePlannedWorkoutRequest => {
                const draft = byDate.get(date)!;

                if (draft.type === 'REST') {
                    return {
                        scheduledDate: date,
                        type: 'REST',
                        title: 'Rest day',
                        targetDistance: null,
                        distanceUnit: null,
                        targetDurationMinutes: null,
                        instructions: 'Rest today. No workout is scheduled.',
                    };
                }

                const title = draft.title.trim();
                const instructions = draft.instructions.trim();

                if (!title || !instructions) {
                    throw new CustomPlanValidationError(`Enter a workout title and instructions for ${date}.`, weekIndex);
                }

                const targetDistance = draft.targetDistance.trim() === '' ? null : Number(draft.targetDistance);

                if (targetDistance !== null && (!Number.isFinite(targetDistance) || targetDistance <= 0)) {
                    throw new CustomPlanValidationError(`Target distance for ${date} must be greater than zero.`, weekIndex);
                }

                return {
                    scheduledDate: date,
                    type: draft.type,
                    title,
                    targetDistance,
                    distanceUnit: targetDistance === null ? null : details.distanceUnit,
                    targetDurationMinutes: optionalMinutes(draft.targetDurationMinutes, `Duration for ${date}`, weekIndex),
                    instructions,
                };
            });

        const trainingDays = workouts.filter(workout => workout.type !== 'REST').length;

        if (trainingDays > metadata.availableTrainingDaysPerWeek) {
            throw new CustomPlanValidationError(
                `Week ${weekIndex + 1} exceeds your ${metadata.availableTrainingDaysPerWeek} available training days.`, weekIndex,
            );
        }

        weeks.push({weekNumber: weekIndex + 1, startDate: dates[offset], workouts,});
    }

    return {
        ...metadata,
        weeks,
    };
}