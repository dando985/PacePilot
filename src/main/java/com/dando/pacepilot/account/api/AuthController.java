package com.dando.pacepilot.account.api;

import com.dando.pacepilot.account.service.UserAccountService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.session.SessionInformation;
import org.springframework.security.core.session.SessionRegistry;
import org.springframework.security.core.session.SessionRegistryImpl;
import org.springframework.security.web.authentication.logout.CookieClearingLogoutHandler;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final UserAccountService accountService;
    private final SessionRegistry sessionRegistry;
    private final SecurityContextLogoutHandler logoutHandler = new SecurityContextLogoutHandler();
    private final CookieClearingLogoutHandler cookieClearingLogoutHandler = new CookieClearingLogoutHandler("JSESSIONID");

    public AuthController(UserAccountService accountService, SessionRegistry sessionRegistry) {
        this.accountService = accountService;
        this.sessionRegistry = sessionRegistry;
    }

    @GetMapping("/csrf")
    public CsrfToken getCsrfToken(CsrfToken csrfToken) {
        return csrfToken;
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public AccountResponse register(@Valid @RequestBody RegisterAccountRequest request) {
        return accountService.register(request);
    }

    @GetMapping("/me")
    public AccountResponse getCurrentAccount() {
        return accountService.getCurrentAccount();
    }

    @PutMapping("/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void changePassword(@Valid @RequestBody ChangePasswordRequest body, HttpServletRequest request,
                               HttpServletResponse response, Authentication authentication) {
        accountService.changeCurrentPassword(body);

        signOutAllSessions(request, response, authentication);
    }

    @DeleteMapping("/me")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteCurrentAccount(@Valid @RequestBody DeleteAccountRequest body, HttpServletRequest request,
                                     HttpServletResponse response, Authentication authentication) {
        accountService.deleteCurrentAccount(body.currentPassword());

        signOutAllSessions(request, response, authentication);
    }

    private void signOutAllSessions(HttpServletRequest request, HttpServletResponse response, Authentication authentication) {
        if (authentication != null) {
            sessionRegistry
                    .getAllSessions(authentication.getPrincipal(), false)
                    .forEach(SessionInformation::expireNow);
        }

        logoutHandler.logout(request, response, authentication);
        cookieClearingLogoutHandler.logout(request, response, authentication);
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ProblemDetail handleAccountFailure(ResponseStatusException exception) {
        String detail = exception.getReason() == null ? "Unable to complete the account request." : exception.getReason();

        return ProblemDetail.forStatusAndDetail(exception.getStatusCode(), detail);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ProblemDetail handleInvalidRequest(MethodArgumentNotValidException exception) {
        String detail = exception.getBindingResult()
                .getAllErrors()
                .stream()
                .map(error -> error.getDefaultMessage())
                .filter(message -> message != null && !message.isBlank())
                .distinct()
                .sorted()
                .collect(Collectors.joining(" "));

        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, detail.isBlank() ? "Invalid account details." : detail);
    }
}