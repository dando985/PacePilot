package com.dando.pacepilot.trainingplan.service;

import com.dando.pacepilot.athlete.service.AthleteProfileService;
import com.dando.pacepilot.trainingplan.api.CreatePlannedWorkoutRequest;
import com.dando.pacepilot.trainingplan.api.CreateTrainingPlanRequest;
import com.dando.pacepilot.trainingplan.api.CreateTrainingWeekRequest;
import com.dando.pacepilot.trainingplan.api.RenameTrainingPlanRequest;
import com.dando.pacepilot.trainingplan.api.UpdateTrainingPlanArchiveRequest;
import com.dando.pacepilot.trainingplan.domain.FitnessGoal;
import com.dando.pacepilot.trainingplan.domain.PlannedWorkout;
import com.dando.pacepilot.trainingplan.domain.TrainingPlan;
import com.dando.pacepilot.trainingplan.domain.TrainingWeek;
import com.dando.pacepilot.trainingplan.exception.InvalidTrainingPlanException;
import com.dando.pacepilot.trainingplan.exception.TrainingPlanNotFoundException;
import com.dando.pacepilot.trainingplan.persistence.TrainingPlanRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class TrainingPlanService {

    private final TrainingPlanRepository planRepository;
    private final AthleteProfileService profileService;

    public TrainingPlanService(TrainingPlanRepository planRepository, AthleteProfileService profileService) {
        this.planRepository = planRepository;
        this.profileService = profileService;
    }

    @Transactional
    public TrainingPlan createPlan(UUID athleteId, CreateTrainingPlanRequest request) {
        // check that athlete exists before creating a plan for them
        profileService.getProfileById(athleteId);

        // create the plan and save it to the repository
        TrainingPlan plan = toDomain(athleteId, request);
        return planRepository.save(plan);
    }

    @Transactional
    public TrainingPlan updatePlan(UUID planId, CreateTrainingPlanRequest request) {
        TrainingPlan existing = getPlanByIdForUpdate(planId);

        try {
            // Associate each existing date with its workout ID.
            Map<LocalDate, UUID> existingIds = new HashMap<>();

            for (TrainingWeek week : existing.weeks()) {
                for (PlannedWorkout workout : week.workouts()) {
                    UUID previousId = existingIds.put(workout.scheduledDate(), workout.id());

                    if (previousId != null) {
                        throw new IllegalArgumentException("This editor supports one workout per date.");
                    }
                }
            }

            Set<LocalDate> requestedDates = new HashSet<>();

            List<TrainingWeek> weeks = request.weeks()
                    .stream()
                    .map(week -> {
                        List<PlannedWorkout> workouts = week.workouts()
                                .stream()
                                .map(workout -> {
                                    if (!requestedDates.add(workout.scheduledDate())) {
                                        throw new IllegalArgumentException("Only one workout can be scheduled per date.");
                                    }

                                    UUID existingId = existingIds.get(workout.scheduledDate());

                                    return new PlannedWorkout(
                                            existingId == null ? UUID.randomUUID() : existingId,
                                            workout.scheduledDate(),
                                            workout.type(),
                                            workout.title(),
                                            workout.targetDistance(),
                                            workout.distanceUnit(),
                                            workout.targetDurationMinutes(),
                                            workout.instructions()
                                    );
                                })
                                .toList();

                        return new TrainingWeek(
                                week.weekNumber(),
                                week.startDate(),
                                workouts
                        );
                    })
                    .toList();

            FitnessGoal goal = new FitnessGoal(
                    request.goal().type(),
                    request.goal().targetDate(),
                    request.goal().targetTimeMinutes()
            );

            if (goal.targetDate().isBefore(request.startDate())) {
                throw new IllegalArgumentException("Goal target date cannot be before the plan start date.");
            }

            TrainingPlan updated = new TrainingPlan(
                    existing.id(),
                    existing.athleteProfileId(),
                    request.name(),
                    request.startDate(),
                    request.endDate(),
                    goal,
                    request.availableTrainingDaysPerWeek(),
                    request.distanceUnit(),
                    existing.archived(),
                    weeks
            );

            return planRepository.update(updated).orElseThrow(() -> new TrainingPlanNotFoundException(planId));
        } catch (IllegalArgumentException exception) {
            throw new InvalidTrainingPlanException(exception);
        }
    }

    @Transactional
    public TrainingPlan getPlanByIdForUpdate(UUID planId) {
        UUID athleteId = profileService.getCurrentProfile().id();

        return planRepository.findByIdForUpdate(planId)
                .filter(plan -> plan.athleteProfileId().equals(athleteId))
                .orElseThrow(() -> new TrainingPlanNotFoundException(planId));
    }

    @Transactional
    public TrainingPlan renamePlan(UUID planId, RenameTrainingPlanRequest request) {
        // verify athlete profile ownership of plan before rename
        getPlanById(planId);

        return planRepository.rename(planId, request.name()).orElseThrow(() -> new TrainingPlanNotFoundException(planId));
    }

    @Transactional
    public TrainingPlan setArchived(UUID planId, UpdateTrainingPlanArchiveRequest request) {
        // verify athlete profile ownership of plan before archiving
        getPlanById(planId);

        return planRepository.setArchived(planId, request.archived()).orElseThrow(() -> new TrainingPlanNotFoundException(planId));
    }

    @Transactional
    public void deletePlan(UUID planId) {
        if (planId == null) {
            throw new IllegalArgumentException("Training plan ID is required.");
        }

        // verify plan ownership before deletion
        TrainingPlan plan = getPlanById(planId);

        planRepository.deleteById(plan.id());
    }

    public TrainingPlan getPlanById(UUID planId) {
        UUID athleteId = profileService.getCurrentProfile().id();

        return planRepository.findById(planId)
                .filter(plan -> plan.athleteProfileId().equals(athleteId))
                .orElseThrow(() -> new TrainingPlanNotFoundException(planId));
    }

    public List<TrainingPlan> findPlansByAthleteId(UUID athleteId) {
        // check that athlete exists before retrieving their plans
        profileService.getProfileById(athleteId);

        return planRepository.findByAthleteProfileId(athleteId);
    }

    // Private helper methods to convert API request objects to domain objects
    private TrainingPlan toDomain(UUID athleteId, CreateTrainingPlanRequest request) {
        try {
            FitnessGoal goal = new FitnessGoal(
                    request.goal().type(),
                    request.goal().targetDate(),
                    request.goal().targetTimeMinutes()
            );

            // convert each CreateTrainingWeekRequest to a TrainingWeek
            List<TrainingWeek> weeks = request.weeks().stream().map(this::toDomainWeek).toList();

            return new TrainingPlan(
                    UUID.randomUUID(),
                    athleteId,
                    request.name(),
                    request.startDate(),
                    request.endDate(),
                    goal,
                    request.availableTrainingDaysPerWeek(),
                    request.distanceUnit(),
                    weeks
            );
        } catch (IllegalArgumentException exception) {
            throw new InvalidTrainingPlanException(exception);
        }
    }

    private TrainingWeek toDomainWeek(CreateTrainingWeekRequest request) {
        List<PlannedWorkout> workouts = request.workouts().stream().map(this::toDomainWorkout).toList();

        return new TrainingWeek(request.weekNumber(), request.startDate(), workouts);
    }

    private PlannedWorkout toDomainWorkout(CreatePlannedWorkoutRequest request) {
        return new PlannedWorkout(
                UUID.randomUUID(),
                request.scheduledDate(),
                request.type(),
                request.title(),
                request.targetDistance(),
                request.distanceUnit(),
                request.targetDurationMinutes(),
                request.instructions()
        );
    }
}