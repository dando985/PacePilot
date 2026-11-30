import type {DistanceUnit} from '../../shared/types/units';

export interface WorkoutLog {
    id: string;
    athleteProfileId: string;
    plannedWorkoutId: string;
    completedDate: string;
    actualDistance: number | null;
    distanceUnit: DistanceUnit | null;
    actualDurationMinutes: number | null;
    stepCount: number | null;
    caloriesBurnedKcal: number | null;
    averageHeartRateBpm: number | null;
    notes: string | null;
}

export interface CreateWorkoutLogRequest {
    completedDate: string;
    actualDistance?: number | null;
    distanceUnit?: DistanceUnit | null;
    actualDurationMinutes?: number | null;
    stepCount?: number | null;
    caloriesBurnedKcal?: number | null;
    averageHeartRateBpm?: number | null;
    notes?: string | null;
}

export interface UpdateWorkoutLogRequest {
    completedDate: string;
    actualDistance: number | null;
    distanceUnit: DistanceUnit | null;
    actualDurationMinutes: number | null;
    stepCount: number | null;
    caloriesBurnedKcal: number | null;
    averageHeartRateBpm: number | null;
    notes: string | null;
}