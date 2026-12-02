import {useState} from 'react';

import TrainingPlanForm from './TrainingPlanForm.tsx';

import {updateTrainingPlan} from '../api/trainingPlans.ts';

import {buildTrainingPlanUpdateRequest, createTrainingPlanEditState} from '../utils/trainingPlanEditing.ts';

import type {TrainingPlanEditorState} from '../utils/trainingPlanEditing.ts';

import type {TrainingPlan} from '../types.ts';
import type {WorkoutLog} from '../../workoutlog/types.ts';

export default function EditTrainingPlanForm(
    props: {
        plan: TrainingPlan;
        logs: WorkoutLog[];
        onUpdated: (plan: TrainingPlan) => void;
        onCancel: () => void;
        onSavingChange: (saving: boolean) => void;
    },
) {
    const [initial] = useState<{
        state: TrainingPlanEditorState | null;
        error: string | null;
    }>(() => {
        try {
            return {
                state: createTrainingPlanEditState(props.plan),
                error: null,
            };
        } catch (error: unknown) {
            return {
                state: null,
                error: error instanceof Error ? error.message : 'Unable to open this plan.',
            };
        }
    });

    if (initial.state === null) {
        return (
            <div>
                <p role="alert">{initial.error}</p>

                <button type="button" onClick={props.onCancel}>
                    Close editor
                </button>
            </div>
        );
    }

    return (
        <TrainingPlanForm
            initialState={initial.state}
            onSave={(details, drafts) =>
                updateTrainingPlan(props.plan.id, buildTrainingPlanUpdateRequest(props.plan, details, drafts, props.logs))
            }
            onSaved={props.onUpdated}
            onCancel={props.onCancel}
            onSavingChange={props.onSavingChange}
        />
    );
}