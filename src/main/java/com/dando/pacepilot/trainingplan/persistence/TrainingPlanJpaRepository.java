package com.dando.pacepilot.trainingplan.persistence;

import jakarta.persistence.LockModeType;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface TrainingPlanJpaRepository extends JpaRepository<TrainingPlanEntity, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select plan from TrainingPlanEntity plan where plan.id = :id")
    Optional<TrainingPlanEntity> findByIdForUpdate(@Param("id") UUID id);

    // Implemented automatically by Spring Data JPA based on the method name.
    // Conceptually:
    // SELECT *
    // FROM training_plans
    // WHERE athlete_profile_id = ?
    // ORDER BY start_date DESC, id ASC;
    List<TrainingPlanEntity> findByAthleteProfileIdOrderByStartDateDescIdAsc(UUID athleteProfileId);
}