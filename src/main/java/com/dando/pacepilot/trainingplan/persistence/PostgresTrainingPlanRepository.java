package com.dando.pacepilot.trainingplan.persistence;

import com.dando.pacepilot.trainingplan.domain.FitnessGoal;
import com.dando.pacepilot.trainingplan.domain.PlannedWorkout;
import com.dando.pacepilot.trainingplan.domain.TrainingPlan;
import com.dando.pacepilot.trainingplan.domain.TrainingWeek;
import com.dando.pacepilot.trainingplan.exception.TrainingPlanEditConflictException;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import jakarta.persistence.Query;
import org.hibernate.query.NativeQuery;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

@Repository
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class PostgresTrainingPlanRepository implements TrainingPlanRepository {

    private final TrainingPlanJpaRepository jpaRepository;

    @PersistenceContext
    private EntityManager entityManager;

    public PostgresTrainingPlanRepository(TrainingPlanJpaRepository jpaRepository) {
        this.jpaRepository = jpaRepository;
    }

    @Override
    @Transactional
    public TrainingPlan save(TrainingPlan plan) {
        TrainingPlanEntity entity = toEntity(plan);
        TrainingPlanEntity savedEntity = jpaRepository.save(entity);
        return toDomain(savedEntity);
    }

    @Override
    @Transactional
    public Optional<TrainingPlan> findByIdForUpdate(UUID id) {
        return jpaRepository.findByIdForUpdate(id).map(this::toDomain);
    }

    @Override
    @Transactional
    public Optional<TrainingPlan> update(TrainingPlan plan) {
        if (jpaRepository.findByIdForUpdate(plan.id()).isEmpty()) {
            return Optional.empty();
        }

        entityManager.flush();

        List<UUID> retainedIds = plan.weeks()
                .stream()
                .flatMap(week -> week.workouts().stream())
                .map(PlannedWorkout::id)
                .toList();

        String parameters = IntStream.range(0, retainedIds.size())
                .mapToObj(index -> ":workout" + index)
                .collect(Collectors.joining(", "));

        // Check whether removing workouts would also remove completion logs.
        Number loggedRemovals = (Number) retainedWorkoutsQuery(
                """
                SELECT count(*)
                FROM workout_logs log
                JOIN planned_workouts workout
                    ON workout.id = log.planned_workout_id
                WHERE workout.plan_id = :planId
                  AND workout.id NOT IN (%s)
                """.formatted(parameters),
                plan.id(),
                retainedIds
        ).getSingleResult();

        if (loggedRemovals.longValue() > 0) {
            throw new TrainingPlanEditConflictException(
                    "Keep dates with logged workouts in the plan. "
                            + "Editing cannot remove their completion history."
            );
        }

        // Remove workouts omitted from the revised plan.
        // The check above ensures these workouts have no completion logs.
        retainedWorkoutsQuery(
                """
                DELETE FROM planned_workouts
                WHERE plan_id = :planId
                  AND id NOT IN (%s)
                """.formatted(parameters),
                plan.id(),
                retainedIds
        ).executeUpdate();

        // Temporarily move retained workouts beyond the final position range.
        // This avoids unique-position conflicts while regrouping weeks.
        Number offset = (Number) entityManager.createNativeQuery(
                        """
                        SELECT coalesce(max(position_in_week), -1) + 1
                        FROM planned_workouts
                        WHERE plan_id = :planId
                        """
                )
                .setParameter("planId", plan.id())
                .getSingleResult();

        int largestNewWeek = plan.weeks()
                .stream()
                .mapToInt(week -> week.workouts().size())
                .max()
                .orElse(0);

        int stagingOffset = Math.max(
                offset.intValue(),
                largestNewWeek
        );

        entityManager.createNativeQuery(
                        """
                        UPDATE planned_workouts
                        SET position_in_week = position_in_week + :offset
                        WHERE plan_id = :planId
                        """
                )
                .setParameter("offset", stagingOffset)
                .setParameter("planId", plan.id())
                .executeUpdate();

        // Create added weeks and update the start dates of retained weeks.
        for (TrainingWeek week : plan.weeks()) {
            entityManager.createNativeQuery(
                            """
                            INSERT INTO training_weeks (
                                plan_id,
                                week_number,
                                start_date
                            )
                            VALUES (:planId, :number, :start)
                            ON CONFLICT (plan_id, week_number)
                            DO UPDATE SET start_date = excluded.start_date
                            """
                    )
                    .setParameter("planId", plan.id())
                    .setParameter("number", week.weekNumber())
                    .setParameter("start", week.startDate())
                    .executeUpdate();
        }

        // Update retained workout rows in place, preserving their IDs and logs.
        // Insert rows for newly added dates.
        for (TrainingWeek week : plan.weeks()) {
            for (int position = 0; position < week.workouts().size(); position++) {
                PlannedWorkout workout = week.workouts().get(position);

                int changed = nativeQuery(
                        """
                        INSERT INTO planned_workouts (
                            id,
                            plan_id,
                            week_number,
                            position_in_week,
                            scheduled_date,
                            workout_type,
                            title,
                            target_distance,
                            distance_unit,
                            target_duration_minutes,
                            instructions
                        )
                        VALUES (
                            :id,
                            :planId,
                            :week,
                            :position,
                            :date,
                            :type,
                            :title,
                            cast(:distance AS double precision),
                            cast(:unit AS varchar),
                            cast(:duration AS integer),
                            :instructions
                        )
                        ON CONFLICT (id)
                        DO UPDATE SET
                            week_number = excluded.week_number,
                            position_in_week = excluded.position_in_week,
                            scheduled_date = excluded.scheduled_date,
                            workout_type = excluded.workout_type,
                            title = excluded.title,
                            target_distance = excluded.target_distance,
                            distance_unit = excluded.distance_unit,
                            target_duration_minutes =
                                excluded.target_duration_minutes,
                            instructions = excluded.instructions
                        WHERE planned_workouts.plan_id = excluded.plan_id
                        """
                )
                        .setParameter("id", workout.id())
                        .setParameter("planId", plan.id())
                        .setParameter("week", week.weekNumber())
                        .setParameter("position", position)
                        .setParameter("date", workout.scheduledDate())
                        .setParameter("type", workout.type().name())
                        .setParameter("title", workout.title())
                        .setParameter(
                                "distance",
                                workout.targetDistance(),
                                Double.class
                        )
                        .setParameter(
                                "unit",
                                workout.distanceUnit() == null
                                        ? null
                                        : workout.distanceUnit().name(),
                                String.class
                        )
                        .setParameter(
                                "duration",
                                workout.targetDurationMinutes(),
                                Integer.class
                        )
                        .setParameter(
                                "instructions",
                                workout.instructions()
                        )
                        .executeUpdate();

                if (changed != 1) {
                    throw new TrainingPlanEditConflictException(
                            "The plan changed while it was being saved. Refresh and try again."
                    );
                }
            }
        }

        // Retained workouts have already moved into their revised weeks.
        entityManager.createNativeQuery(
                        """
                        DELETE FROM training_weeks
                        WHERE plan_id = :planId
                          AND week_number > :count
                        """
                )
                .setParameter("planId", plan.id())
                .setParameter("count", plan.weeks().size())
                .executeUpdate();

        // Update editable plan details while retaining ownership and archive status.
        nativeQuery(
                """
                UPDATE training_plans
                SET name = :name,
                    start_date = :start,
                    end_date = :end,
                    goal_type = :goal,
                    goal_target_date = :targetDate,
                    goal_target_time_minutes =
                        cast(:targetTime AS integer),
                    available_training_days_per_week = :days,
                    distance_unit = :unit
                WHERE id = :planId
                """
        )
                .setParameter("name", plan.name())
                .setParameter("start", plan.startDate())
                .setParameter("end", plan.endDate())
                .setParameter("goal", plan.goal().type().name())
                .setParameter(
                        "targetDate",
                        plan.goal().targetDate()
                )
                .setParameter(
                        "targetTime",
                        plan.goal().targetTimeMinutes(),
                        Integer.class
                )
                .setParameter(
                        "days",
                        plan.availableTrainingDaysPerWeek()
                )
                .setParameter("unit", plan.distanceUnit().name())
                .setParameter("planId", plan.id())
                .executeUpdate();

        // Native SQL bypasses managed entity state.
        // Reload the graph to obtain the revised weeks and workouts.
        entityManager.clear();

        return jpaRepository.findById(plan.id()).map(this::toDomain);
    }

    private Query retainedWorkoutsQuery(String sql, UUID planId, List<UUID> retainedIds) {
        Query query = entityManager.createNativeQuery(sql)
                .setParameter("planId", planId);

        for (int index = 0; index < retainedIds.size(); index++) {
            query.setParameter("workout" + index, retainedIds.get(index));
        }

        return query;
    }

    private NativeQuery<?> nativeQuery(String sql) {
        return entityManager.createNativeQuery(sql).unwrap(NativeQuery.class);
    }

    @Override
    @Transactional
    public Optional<TrainingPlan> rename(UUID planId, String newName) {
        return jpaRepository.findById(planId)
                .map(entity -> {
                    entity.rename(newName);
                    return toDomain(entity);
                });
    }

    @Override
    @Transactional
    public Optional<TrainingPlan> setArchived(UUID planId, boolean archived) {
        return jpaRepository.findById(planId)
                .map(entity -> {
                    entity.setArchived(archived);
                    return toDomain(entity);
                });
    }

    @Override
    public Optional<TrainingPlan> findById(UUID id) {
        return jpaRepository.findById(id).map(this::toDomain);
    }

    @Override
    public List<TrainingPlan> findByAthleteProfileId(UUID athleteProfileId) {
        return jpaRepository
                .findByAthleteProfileIdOrderByStartDateDescIdAsc(athleteProfileId)
                .stream()
                .map(this::toDomain)
                .toList();
    }

    @Override
    @Transactional
    public void deleteById(UUID id) {
        jpaRepository.deleteById(id);
    }

    private TrainingPlanEntity toEntity(TrainingPlan plan) {
        FitnessGoal goal = plan.goal();

        TrainingPlanEntity planEntity = new TrainingPlanEntity(
                plan.id(),
                plan.athleteProfileId(),
                plan.name(),
                plan.startDate(),
                plan.endDate(),
                goal.type(),
                goal.targetDate(),
                goal.targetTimeMinutes(),
                plan.availableTrainingDaysPerWeek(),
                plan.distanceUnit()
        );

        // Set the archived status of the plan entity based on the domain model
        planEntity.setArchived(plan.archived());

        for (TrainingWeek week : plan.weeks()) {
            TrainingWeekEntity weekEntity = new TrainingWeekEntity(planEntity, week.weekNumber(), week.startDate());

            for (int position = 0; position < week.workouts().size(); position++) {
                PlannedWorkout workout = week.workouts().get(position);

                PlannedWorkoutEntity workoutEntity = new PlannedWorkoutEntity(
                        workout.id(),
                        weekEntity,
                        position,
                        workout.scheduledDate(),
                        workout.type(),
                        workout.title(),
                        workout.targetDistance(),
                        workout.distanceUnit(),
                        workout.targetDurationMinutes(),
                        workout.instructions()
                );

                weekEntity.addWorkout(workoutEntity);
            }

            planEntity.addWeek(weekEntity);
        }

        return planEntity;
    }

    private TrainingPlan toDomain(TrainingPlanEntity entity) {
        FitnessGoal goal = new FitnessGoal(
                entity.getGoalType(),
                entity.getGoalTargetDate(),
                entity.getGoalTargetTimeMinutes()
        );

        List<TrainingWeek> weeks = entity.getWeeks().stream().map(this::toDomainWeek).toList();

        return new TrainingPlan(
                entity.getId(),
                entity.getAthleteProfileId(),
                entity.getName(),
                entity.getStartDate(),
                entity.getEndDate(),
                goal,
                entity.getAvailableTrainingDaysPerWeek(),
                entity.getDistanceUnit(),
                entity.isArchived(),
                weeks
        );
    }

    private TrainingWeek toDomainWeek(TrainingWeekEntity entity) {
        List<PlannedWorkout> workouts = entity.getWorkouts().stream().map(this::toDomainWorkout).toList();

        return new TrainingWeek(entity.getId().getWeekNumber(), entity.getStartDate(), workouts);
    }

    private PlannedWorkout toDomainWorkout(PlannedWorkoutEntity entity) {
        return new PlannedWorkout(
                entity.getId(),
                entity.getScheduledDate(),
                entity.getType(),
                entity.getTitle(),
                entity.getTargetDistance(),
                entity.getDistanceUnit(),
                entity.getTargetDurationMinutes(),
                entity.getInstructions()
        );
    }
}