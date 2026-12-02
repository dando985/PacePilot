package com.dando.pacepilot.trainingplan.api;

import com.dando.pacepilot.ai.embedding.exception.EmbeddingException;
import com.dando.pacepilot.ai.generation.exception.TextGenerationException;
import com.dando.pacepilot.trainingplan.domain.TrainingPlan;
import com.dando.pacepilot.trainingplan.exception.InvalidTrainingPlanException;
import com.dando.pacepilot.trainingplan.exception.TrainingPlanEditConflictException;
import com.dando.pacepilot.trainingplan.generation.TrainingPlanGenerationService;
import com.dando.pacepilot.trainingplan.service.TrainingPlanService;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.util.List;
import java.util.UUID;

@RestController
public class TrainingPlanController {

    private final TrainingPlanService planService;
    private final TrainingPlanGenerationService generationService;

    public TrainingPlanController(TrainingPlanService planService, TrainingPlanGenerationService generationService) {
        this.planService = planService;
        this.generationService = generationService;
    }

    // Creates a new training plan for the specified athlete using data in the request body
    @PostMapping("/api/athletes/{athleteId}/training-plans")
    public ResponseEntity<TrainingPlan> createPlan(@PathVariable UUID athleteId, @Valid @RequestBody CreateTrainingPlanRequest request) {
        TrainingPlan plan = planService.createPlan(athleteId, request);
        URI location = URI.create("/api/training-plans/" + plan.id());

        return ResponseEntity.created(location).body(plan);
    }

    // Generates a new training plan for the specified athlete using data from LLM
    @PostMapping("/api/athletes/{athleteId}/training-plans/generate")
    public ResponseEntity<TrainingPlan> generatePlan(@PathVariable UUID athleteId, @Valid @RequestBody GenerateTrainingPlanRequest request) {
        TrainingPlan plan = generationService.generatePlan(athleteId, request);
        URI location = URI.create("/api/training-plans/" + plan.id());

        return ResponseEntity.created(location).body(plan);
    }

    @PutMapping("/api/training-plans/{planId}")
    public TrainingPlan updatePlan(@PathVariable UUID planId, @Valid @RequestBody CreateTrainingPlanRequest request) {
        return planService.updatePlan(planId, request);
    }

    @PatchMapping("/api/training-plans/{planId}/name")
    public TrainingPlan renamePlan(@PathVariable UUID planId, @Valid @RequestBody RenameTrainingPlanRequest request) {
        return planService.renamePlan(planId, request);
    }

    @PatchMapping("/api/training-plans/{planId}/archived")
    public TrainingPlan setArchived(@PathVariable UUID planId, @Valid @RequestBody UpdateTrainingPlanArchiveRequest request) {
        return planService.setArchived(planId, request);
    }

    @GetMapping("/api/training-plans/{planId}")
    public TrainingPlan getPlanById(@PathVariable UUID planId) {
        return planService.getPlanById(planId);
    }

    @GetMapping("/api/athletes/{athleteId}/training-plans")
    public List<TrainingPlan> findPlansByAthleteId(@PathVariable UUID athleteId) {
        return planService.findPlansByAthleteId(athleteId);
    }

    @DeleteMapping("/api/training-plans/{planId}")
    public ResponseEntity<Void> deletePlan(@PathVariable UUID planId) {
        planService.deletePlan(planId);
        return ResponseEntity.noContent().build();
    }

    @ExceptionHandler(InvalidTrainingPlanException.class)
    public ProblemDetail handleInvalidPlan(InvalidTrainingPlanException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, exception.getMessage());
    }

    @ExceptionHandler({TextGenerationException.class, EmbeddingException.class})
    public ProblemDetail handleGenerationFailure(RuntimeException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_GATEWAY, exception.getMessage());
    }

    @ExceptionHandler(TrainingPlanEditConflictException.class)
    public ProblemDetail handleEditConflict(TrainingPlanEditConflictException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, exception.getMessage());
    }
}