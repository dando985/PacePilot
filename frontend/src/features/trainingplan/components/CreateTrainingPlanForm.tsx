import TrainingPlanForm from './TrainingPlanForm.tsx';

import {createTrainingPlan} from '../api/trainingPlans.ts';
import {buildCustomTrainingPlanRequest} from '../utils/customTrainingPlan.ts';

import type {TrainingPlan} from '../types.ts';

export default function CreateTrainingPlanForm(props: { athleteId: string; onCreated: (plan: TrainingPlan) => void; }) {
    return (
        <TrainingPlanForm
            onSave={(details, drafts) =>
                createTrainingPlan(props.athleteId, buildCustomTrainingPlanRequest(details, drafts))
            }
            onSaved={props.onCreated}
        />
    );
}