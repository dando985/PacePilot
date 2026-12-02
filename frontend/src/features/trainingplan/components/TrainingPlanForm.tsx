import {useRef, useState} from 'react';

import {ApiError} from '../../../shared/api/client.ts';

import {convertCustomWorkoutDistances, createCustomWorkoutDrafts, CustomPlanValidationError, MAX_TARGET_MINUTES} from '../utils/customTrainingPlan.ts';

import type {CustomPlanDetails, CustomWorkoutDraft} from '../utils/customTrainingPlan.ts';

import type {GoalType, TrainingPlan, WorkoutType} from '../types.ts';

import type {TrainingPlanEditorState} from '../utils/trainingPlanEditing.ts';

import type {DistanceUnit} from '../../../shared/types/units.ts';

const goalOptions: {value: GoalType; label: string}[] = [
    {value: 'GENERAL_FITNESS', label: 'General fitness'},
    {value: 'FIVE_K', label: '5K'},
    {value: 'TEN_K', label: '10K'},
    {value: 'HALF_MARATHON', label: 'Half marathon'},
    {value: 'MARATHON', label: 'Marathon'},
];

const workoutOptions: {value: WorkoutType; label: string}[] = [
    {value: 'REST', label: 'Rest day'},
    {value: 'WALK', label: 'Walk'},
    {value: 'EASY_RUN', label: 'Easy run'},
    {value: 'RECOVERY_RUN', label: 'Recovery run'},
    {value: 'LONG_RUN', label: 'Long run'},
    {value: 'TEMPO_RUN', label: 'Tempo run'},
    {value: 'INTERVALS', label: 'Intervals'},
    {value: 'STRENGTH', label: 'Strength training'},
    {value: 'CROSS_TRAINING', label: 'Cross training'},
    {value: 'RACE', label: 'Race'},
];

const dateFormatter = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
});

function formatDate(value: string): string {
    return dateFormatter.format(new Date(`${value}T00:00:00Z`));
}

function initialDetails(): CustomPlanDetails {
    const now = new Date();

    const startDate = [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, '0'),
        String(now.getDate()).padStart(2, '0'),
    ].join('-');

    const end = new Date(`${startDate}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 6);

    const endDate = end.toISOString().slice(0, 10);

    return {
        name: '',
        startDate,
        endDate,
        goalType: 'GENERAL_FITNESS',
        targetDate: endDate,
        targetTimeMinutes: '',
        availableTrainingDaysPerWeek: '3',
        distanceUnit: 'MILES',
    };
}

export default function TrainingPlanForm(
    props: {
        initialState?: TrainingPlanEditorState;
        onSave: (
            details: CustomPlanDetails,
            drafts: CustomWorkoutDraft[],
        ) => Promise<TrainingPlan>;
        onSaved: (plan: TrainingPlan) => void;
        onCancel?: () => void;
        onSavingChange?: (saving: boolean) => void;
    },
) {
    const editing = props.initialState !== undefined;

    const [details, setDetails] = useState<CustomPlanDetails>(
        () => props.initialState?.details ?? initialDetails(),
    );

    const [drafts, setDrafts] = useState<CustomWorkoutDraft[]>(
        () => props.initialState?.drafts ?? [],
    );

    const [step, setStep] = useState<'details' | 'workouts'>(
        editing ? 'workouts' : 'details',
    );

    const [weekIndex, setWeekIndex] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);

    const pending = useRef(false);

    const weekCount = Math.ceil(drafts.length / 7);
    const unitLabel = details.distanceUnit === 'MILES' ? 'mi' : 'km';

    function changeDetails<Key extends keyof CustomPlanDetails>(key: Key, value: CustomPlanDetails[Key]) {
        setDetails(current => ({
            ...current,
            [key]: value,
        }));
    }

    function changeDistanceUnit(unit: DistanceUnit) {
        setDrafts(current =>
            convertCustomWorkoutDistances(
                current,
                details.distanceUnit,
                unit,
            ),
        );

        changeDetails('distanceUnit', unit);
    }

    function changeWorkout(date: string, changes: Partial<CustomWorkoutDraft>) {
        setDrafts(current =>
            current.map(workout => workout.scheduledDate === date ? {...workout, ...changes} : workout),
        );
    }

    function changeWorkoutType(draft: CustomWorkoutDraft, type: WorkoutType) {
        const oldLabel = workoutOptions.find(option => option.value === draft.type)?.label;

        const label = workoutOptions.find(option => option.value === type)!.label;

        changeWorkout(draft.scheduledDate, {type, title: draft.title === '' || draft.title === oldLabel ? label : draft.title});
    }

    function showValidationError(failure: unknown) {
        setError(failure instanceof Error ? failure.message : 'Check the plan details and workouts.',);

        if (failure instanceof CustomPlanValidationError && failure.weekIndex !== undefined) {
            setWeekIndex(failure.weekIndex);
        }
    }

    async function handleSubmit(form: HTMLFormElement) {
        if (pending.current || saved || !form.reportValidity()) {
            return;
        }

        setError(null);

        if (step === 'details') {
            try {
                const originals =
                    props.initialState === undefined
                        ? []
                        : convertCustomWorkoutDistances(
                            props.initialState.drafts,
                            props.initialState.details.distanceUnit,
                            details.distanceUnit,
                        );

                setDrafts(
                    createCustomWorkoutDrafts(
                        details,
                        [...originals, ...drafts],
                    ),
                );

                setWeekIndex(0);
                setStep('workouts');
            } catch (failure: unknown) {
                showValidationError(failure);
            }

            return;
        }

        pending.current = true;
        setSaving(true);
        props.onSavingChange?.(true);

        let created: TrainingPlan;

        try {
            created = await props.onSave(details, drafts);
        } catch (failure: unknown) {
            if (failure instanceof CustomPlanValidationError) {
                showValidationError(failure);
            } else {
                setError(
                    failure instanceof ApiError
                        ? failure.message
                        : 'Unable to confirm the save. Refresh training plans to check whether your changes were saved.',
                );
            }

            return;
        } finally {
            pending.current = false;
            setSaving(false);
            props.onSavingChange?.(false);
        }

        setSaved(true);
        props.onSaved(created);
    }

    return (
        <form
            className="custom-plan-form"
            aria-label={editing ? 'Edit training plan' : 'Create custom training plan'}
            aria-busy={saving}
            onSubmit={event => {
                event.preventDefault();
                void handleSubmit(event.currentTarget);
            }}
        >
            <h3>
                {editing ? 'Edit training plan' : 'Create a custom training plan'}
            </h3>

            <p>
                {editing
                    ? 'Update the plan details or edit workouts for individual dates.'
                    : 'Choose your plan details, then enter workouts for individual dates. You can plan up to 26 weeks.'}
            </p>

            {step === 'details' ? (
                <>
                    <fieldset
                        className="custom-plan-details"
                        disabled={saving || saved}
                    >
                        <legend>Plan details</legend>

                        <label>
                            Plan name
                            <input
                                name="name"
                                value={details.name}
                                required
                                onChange={event =>
                                    changeDetails(
                                        'name',
                                        event.currentTarget.value,
                                    )
                                }
                            />
                        </label>

                        <label>
                            Start date
                            <input
                                name="startDate"
                                type="date"
                                value={details.startDate}
                                required
                                onChange={event =>
                                    changeDetails(
                                        'startDate',
                                        event.currentTarget.value,
                                    )
                                }
                            />
                        </label>

                        <label>
                            End date
                            <input
                                name="endDate"
                                type="date"
                                min={details.startDate}
                                value={details.endDate}
                                required
                                onChange={event =>
                                    changeDetails(
                                        'endDate',
                                        event.currentTarget.value,
                                    )
                                }
                            />
                        </label>

                        <label>
                            Available training days per week
                            <input
                                name="availableTrainingDaysPerWeek"
                                type="number"
                                min={1}
                                max={7}
                                step={1}
                                value={details.availableTrainingDaysPerWeek}
                                required
                                onChange={event =>
                                    changeDetails(
                                        'availableTrainingDaysPerWeek',
                                        event.currentTarget.value,
                                    )
                                }
                            />
                        </label>

                        <label>
                            Distance unit
                            <select
                                name="distanceUnit"
                                value={details.distanceUnit}
                                onChange={event =>
                                    changeDistanceUnit(
                                        event.currentTarget.value as DistanceUnit,
                                    )
                                }
                            >
                                <option value="MILES">Miles</option>
                                <option value="KILOMETERS">
                                    Kilometers
                                </option>
                            </select>
                        </label>
                    </fieldset>

                    <fieldset
                        className="custom-plan-details"
                        disabled={saving || saved}
                    >
                        <legend>Fitness goal</legend>

                        <label>
                            Goal
                            <select
                                name="goalType"
                                value={details.goalType}
                                onChange={event =>
                                    changeDetails(
                                        'goalType',
                                        event.currentTarget.value as GoalType,
                                    )
                                }
                            >
                                {goalOptions.map(option => (
                                    <option
                                        key={option.value}
                                        value={option.value}
                                    >
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label>
                            Goal target date
                            <input
                                name="targetDate"
                                type="date"
                                min={details.startDate}
                                value={details.targetDate}
                                required
                                onChange={event =>
                                    changeDetails(
                                        'targetDate',
                                        event.currentTarget.value,
                                    )
                                }
                            />

                            <small>
                                This can be later than the end of your plan.
                            </small>
                        </label>

                        <label>
                            Target finish time in minutes (optional)
                            <input
                                name="targetTimeMinutes"
                                type="number"
                                min={1}
                                max={MAX_TARGET_MINUTES}
                                step={1}
                                value={details.targetTimeMinutes}
                                onChange={event =>
                                    changeDetails(
                                        'targetTimeMinutes',
                                        event.currentTarget.value,
                                    )
                                }
                            />
                        </label>
                    </fieldset>
                </>
            ) : (
                <>
                    <div className="custom-plan-summary">
                        <strong>{details.name}</strong>

                        <p>
                            {formatDate(details.startDate)}
                            {' – '}
                            {formatDate(details.endDate)}
                        </p>

                        <p>
                            Up to {details.availableTrainingDaysPerWeek}
                            {' '}training days per week. Weeks begin on
                            your plan&apos;s start date.
                        </p>

                        <p>
                            Dates begin as rest days. Choose a workout
                            type to add a session. Distance targets
                            use {unitLabel}.
                        </p>

                        <button
                            type="button"
                            disabled={saving || saved}
                            onClick={() => {
                                setStep('details');
                                setError(null);
                            }}
                        >
                            Edit plan details
                        </button>
                    </div>

                    <nav
                        className="custom-plan-week-navigation"
                        aria-label="Workout weeks"
                    >
                        <button
                            type="button"
                            disabled={weekIndex === 0 || saving || saved}
                            onClick={() =>
                                setWeekIndex(current => current - 1)
                            }
                        >
                            Previous week
                        </button>

                        <label>
                            Week
                            <select
                                value={weekIndex}
                                disabled={saving || saved}
                                onChange={event =>
                                    setWeekIndex(
                                        Number(event.currentTarget.value),
                                    )
                                }
                            >
                                {Array.from(
                                    {length: weekCount},
                                    (_, index) => (
                                        <option key={index} value={index}>
                                            Week {index + 1} of {weekCount}
                                        </option>
                                    ),
                                )}
                            </select>
                        </label>

                        <button
                            type="button"
                            disabled={
                                weekIndex === weekCount - 1
                                || saving
                                || saved
                            }
                            onClick={() =>
                                setWeekIndex(current => current + 1)
                            }
                        >
                            Next week
                        </button>
                    </nav>

                    {drafts
                        .slice(weekIndex * 7, weekIndex * 7 + 7)
                        .map(draft => (
                            <fieldset
                                key={draft.scheduledDate}
                                className="custom-plan-day"
                                disabled={saving || saved}
                            >
                                <legend>
                                    <time dateTime={draft.scheduledDate}>
                                        {formatDate(draft.scheduledDate)}
                                    </time>
                                </legend>

                                <label>
                                    Workout type
                                    <select
                                        value={draft.type}
                                        onChange={event =>
                                            changeWorkoutType(
                                                draft,
                                                event.currentTarget.value as WorkoutType,
                                            )
                                        }
                                    >
                                        {workoutOptions.map(option => (
                                            <option
                                                key={option.value}
                                                value={option.value}
                                            >
                                                {option.label}
                                            </option>
                                        ))}
                                    </select>
                                </label>

                                {draft.type === 'REST' ? (
                                    <p>
                                        Rest day. No workout is scheduled.
                                    </p>
                                ) : (
                                    <>
                                        <label>
                                            Workout title
                                            <input
                                                value={draft.title}
                                                required
                                                onChange={event =>
                                                    changeWorkout(
                                                        draft.scheduledDate,
                                                        {
                                                            title: event.currentTarget.value,
                                                        },
                                                    )
                                                }
                                            />
                                        </label>

                                        <label>
                                            Target distance in {unitLabel}
                                            {' '}(optional)
                                            <input
                                                type="number"
                                                min={0}
                                                step="any"
                                                value={draft.targetDistance}
                                                onChange={event =>
                                                    changeWorkout(
                                                        draft.scheduledDate,
                                                        {
                                                            targetDistance: event.currentTarget.value,
                                                        },
                                                    )
                                                }
                                            />
                                        </label>

                                        <label>
                                            Target duration in minutes
                                            {' '}(optional)
                                            <input
                                                type="number"
                                                min={1}
                                                max={MAX_TARGET_MINUTES}
                                                step={1}
                                                value={draft.targetDurationMinutes}
                                                onChange={event =>
                                                    changeWorkout(
                                                        draft.scheduledDate,
                                                        {
                                                            targetDurationMinutes: event.currentTarget.value,
                                                        },
                                                    )
                                                }
                                            />
                                        </label>

                                        <label className="custom-plan-instructions">
                                            Workout instructions
                                            <textarea
                                                rows={3}
                                                value={draft.instructions}
                                                required
                                                onChange={event =>
                                                    changeWorkout(
                                                        draft.scheduledDate,
                                                        {
                                                            instructions: event.currentTarget.value,
                                                        },
                                                    )
                                                }
                                            />
                                        </label>
                                    </>
                                )}
                            </fieldset>
                        ))}
                </>
            )}

            {error !== null && <p role="alert">{error}</p>}

            <button type="submit" disabled={saving || saved}>
                {saving
                    ? 'Saving plan...'
                    : saved
                        ? 'Plan saved'
                        : step === 'details'
                            ? 'Edit daily workouts'
                            : editing
                                ? 'Save plan changes'
                                : 'Save custom plan'}
            </button>

            {props.onCancel !== undefined && (
                <button
                    type="button"
                    disabled={saving || saved}
                    onClick={props.onCancel}
                >
                    Cancel editing
                </button>
            )}
        </form>
    );
}