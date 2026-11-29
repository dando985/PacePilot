package com.dando.pacepilot.account.service;

import com.dando.pacepilot.account.api.AccountResponse;
import com.dando.pacepilot.account.api.ChangePasswordRequest;
import com.dando.pacepilot.account.api.RegisterAccountRequest;
import com.dando.pacepilot.account.persistence.UserAccountEntity;
import com.dando.pacepilot.account.persistence.UserAccountJpaRepository;
import com.dando.pacepilot.account.security.AccountUserDetailsService.AccountPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.hibernate.exception.ConstraintViolationException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;

// Handles registration, retrieving the signed-in account, and account deletion.
@Service
@Validated
public class UserAccountService {

    private final UserAccountJpaRepository accountRepository;
    private final PasswordEncoder passwordEncoder;

    public UserAccountService(UserAccountJpaRepository accountRepository, PasswordEncoder passwordEncoder) {
        this.accountRepository = accountRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional
    public AccountResponse register(@NotNull @Valid RegisterAccountRequest request) {
        String email = request.email().strip().toLowerCase(Locale.ROOT);
        String passwordHash = passwordEncoder.encode(request.password());

        UserAccountEntity account = new UserAccountEntity(
                UUID.randomUUID(),
                email,
                passwordHash,
                Instant.now()
        );

        try {
            UserAccountEntity savedAccount = accountRepository.saveAndFlush(account);
            return AccountResponse.from(savedAccount);
        } catch (DataIntegrityViolationException exception) {
            if (isDuplicateEmail(exception)) {
                throw new ResponseStatusException(
                        HttpStatus.CONFLICT, "Unable to register an account with these details.", exception
                );
            }

            throw exception;
        }
    }

    // reads authenticated identity from Spring's security context, looks up account, and returns its safe metadata
    @Transactional(readOnly = true)
    public AccountResponse getCurrentAccount() {
        return AccountResponse.from(findCurrentAccount());
    }

    @Transactional
    public void changeCurrentPassword(@NotNull @Valid ChangePasswordRequest request) {
        UserAccountEntity account = findCurrentAccount();
        verifyCurrentPassword(account, request.currentPassword());

        String newPassword = request.newPassword();

        if (passwordEncoder.matches(newPassword, account.getPasswordHash())) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "The new password must be different from the current password."
            );
        }

        String newPasswordHash = passwordEncoder.encode(newPassword);

        account.changePasswordHash(newPasswordHash);
        accountRepository.save(account);
    }

    @Transactional
    public void deleteCurrentAccount(String currentPassword) {
        UserAccountEntity account = findCurrentAccount();

        if (currentPassword == null || currentPassword.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Current password is required.");
        }

        if (currentPassword.length() > 72 || currentPassword.getBytes(StandardCharsets.UTF_8).length > 72
                || !passwordEncoder.matches(currentPassword, account.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The current password is incorrect.");
        }

        accountRepository.delete(account);
    }

    // reads permanent account ID from AccountPrincipal
    private UserAccountEntity findCurrentAccount() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();

        if (authentication == null
                || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken
                || !(authentication.getPrincipal() instanceof AccountPrincipal principal)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication is required.");
        }

        return accountRepository
                .findById(principal.getAccountId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication is required."));
    }

    private void verifyCurrentPassword(UserAccountEntity account, String currentPassword) {
        if (currentPassword == null || currentPassword.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Current password is required.");
        }

        if (currentPassword.length() > 72
                || currentPassword.getBytes(StandardCharsets.UTF_8).length > 72
                || !passwordEncoder.matches(currentPassword, account.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The current password is incorrect.");
        }
    }


    // Identifies violations of the case-insensitive email uniqueness constraint.
    private boolean isDuplicateEmail(DataIntegrityViolationException exception) {
        Throwable cause = exception;

        while (cause != null) {
            if (cause instanceof ConstraintViolationException violation
                    && "user_accounts_email_unique".equals(violation.getConstraintName())) {
                return true;
            }

            cause = cause.getCause();
        }

        return false;
    }
}