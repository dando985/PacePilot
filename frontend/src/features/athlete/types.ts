import type {WeightUnit} from '../../shared/types/units';

export type Gender =
    | 'MALE'
    | 'FEMALE'
    | 'NON_BINARY'
    | 'OTHER'
    | 'PREFER_NOT_TO_SAY';

export type ExperienceLevel =
    | 'BEGINNER'
    | 'INTERMEDIATE'
    | 'ADVANCED';

export interface AthleteProfile {
    id: string;
    displayName: string;
    birthDate: string;
    weight: number;
    weightUnit: WeightUnit;
    gender: Gender;
    experienceLevel: ExperienceLevel;
}

export interface CreateAthleteProfileRequest {
    displayName: string;
    birthDate: string;
    weight: number;
    weightUnit: WeightUnit;
    gender: Gender;
    experienceLevel: ExperienceLevel;
}

export interface UpdateAthleteProfileRequest {
    displayName: string;
    birthDate: string;
    weight: number;
    weightUnit: WeightUnit;
    gender: Gender;
    experienceLevel: ExperienceLevel;
}