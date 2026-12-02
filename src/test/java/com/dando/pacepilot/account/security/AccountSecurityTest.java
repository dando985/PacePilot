package com.dando.pacepilot.account.security;

import com.dando.pacepilot.account.api.AuthController;
import com.dando.pacepilot.account.persistence.UserAccountEntity;
import com.dando.pacepilot.account.persistence.UserAccountJpaRepository;
import com.dando.pacepilot.account.service.UserAccountService;
import com.dando.pacepilot.configuration.SecurityConfiguration;
import jakarta.servlet.Filter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.core.session.SessionInformation;
import org.springframework.security.core.session.SessionRegistry;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.test.context.junit.jupiter.web.SpringJUnitWebConfig;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import static org.springframework.test.web.servlet.setup.MockMvcBuilders.webAppContextSetup;

@SpringJUnitWebConfig(AccountSecurityTest.TestConfig.class)
class AccountSecurityTest {

    private static final String EMAIL = "runner@example.com";
    private static final String PASSWORD = "original-password-123";
    private static final String NEW_PASSWORD = "changed-password-456";

    @Autowired
    private WebApplicationContext context;

    @Autowired
    private UserAccountJpaRepository accountRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private SessionRegistry sessionRegistry;

    private MockMvc mvc;
    private UserAccountEntity account;

    @BeforeEach
    void setUp() {
        // reset the mock repository to clear any previous interactions or stubbing
        reset(accountRepository);

        // the Spring test context is reused, so clear previous session records.
        for (Object principal : sessionRegistry.getAllPrincipals()) {
            for (SessionInformation session : sessionRegistry.getAllSessions(principal, true)) {
                sessionRegistry.removeSessionInformation(session.getSessionId());
            }
        }

        account = new UserAccountEntity(
                UUID.randomUUID(),
                EMAIL,
                passwordEncoder.encode(PASSWORD),
                Instant.EPOCH
        );

        // mock the repository to return the account when queried by email
        when(accountRepository.findByEmailIgnoreCase(EMAIL)).thenReturn(Optional.of(account));

        // mock the repository to return the account when queried by ID
        when(accountRepository.findById(account.getId())).thenReturn(Optional.of(account));

        // build the MockMvc instance with the Spring Security filter chain
        mvc = webAppContextSetup(context).addFilters(context.getBean("springSecurityFilterChain", Filter.class)).build();
    }

    @Test
    void registersWithANormalizedEmailAndHashedPassword() throws Exception {
        // mock the repository to return the saved account when saving a new account
        when(accountRepository.saveAndFlush(any(UserAccountEntity.class))).thenAnswer(invocation -> invocation.getArgument(0));

        // create a new session for the registration request
        MockHttpSession session = new MockHttpSession(context.getServletContext());

        // perform the registration request with CSRF token and JSON body
        mvc.perform(withCsrf(post("/api/auth/register"), session)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "New.Runner@Example.com",
                                  "password": "new-password"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.email").value("new.runner@example.com")) // ensure the email is normalized to lowercase
                .andExpect(jsonPath("$.password").doesNotExist())   // ensure the password is not returned in the response
                .andExpect(jsonPath("$.passwordHash").doesNotExist());  // ensure the password hash is not returned in the response

        // capture the saved account entity to verify its properties
        ArgumentCaptor<UserAccountEntity> saved = ArgumentCaptor.forClass(UserAccountEntity.class);

        // verify that the repository's saveAndFlush method was called with the captured account entity
        verify(accountRepository).saveAndFlush(saved.capture());

        // assert that the saved account has the normalized email and a hashed password
        assertEquals("new.runner@example.com", saved.getValue().getEmail());

        // assert that the saved password hash is not equal to the plain text password
        assertNotEquals("new-password", saved.getValue().getPasswordHash());

        // assert that the saved password hash matches the original plain text password when encoded
        assertTrue(passwordEncoder.matches("new-password", saved.getValue().getPasswordHash()));
    }

    @Test
    void logsInUsingTheStoredPasswordHash() throws Exception {
        // perform a login request with the correct email and password, and expect a 204 No Content response
        MockHttpSession session = login();

        // perform a request to retrieve the authenticated user's information using the session from the login
        mvc.perform(get("/api/auth/me").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(account.getId().toString()))
                .andExpect(jsonPath("$.email").value(EMAIL))
                .andExpect(jsonPath("$.password").doesNotExist())
                .andExpect(jsonPath("$.passwordHash").doesNotExist());
    }

    @Test
    void rejectsUnauthenticatedRequestsAndIncorrectLoginCredentials() throws Exception {

        // perform a request to retrieve the authenticated user's information without logging in, and expect a 401 Unauthorized response
        mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());

        // perform a login request with the correct email but incorrect password, and expect a 401 Unauthorized response
        MockHttpSession session = new MockHttpSession(context.getServletContext());
        mvc.perform(withCsrf(post("/api/auth/login"), session)
                        .param("email", EMAIL)
                        .param("password", "incorrect-password"))
                .andExpect(status().isUnauthorized());

        // perform a request to retrieve the authenticated user's information using the session from the failed login, and expect a 401 Unauthorized response
        mvc.perform(get("/api/auth/me").session(session)).andExpect(status().isUnauthorized());
    }

    @Test
    void requiresCsrfForLoginAndAuthenticatedPasswordChanges() throws Exception {

        // perform a login request without a CSRF token, and expect a 403 Forbidden response
        mvc.perform(post("/api/auth/login")
                        .param("email", EMAIL)
                        .param("password", PASSWORD))
                .andExpect(status().isForbidden());

        // perform a password change request without a CSRF token, and expect a 403 Forbidden response
        MockHttpSession session = login();
        String originalHash = account.getPasswordHash();
        mvc.perform(passwordChange(PASSWORD).session(session)).andExpect(status().isForbidden());

        // assert that the password hash has not changed after the failed password change request
        assertEquals(originalHash, account.getPasswordHash());

        // verify that the repository's save method was never called, indicating that no changes were persisted
        verify(accountRepository, never()).save(any(UserAccountEntity.class));
    }

    @Test
    void rejectsAnIncorrectCurrentPasswordWithoutSigningOutTheAccount() throws Exception {

        // perform a password change request with an incorrect current password, and expect a 400 Bad Request response
        MockHttpSession session = login();
        String originalHash = account.getPasswordHash();
        mvc.perform(withCsrf(
                        passwordChange("incorrect-password"),
                        session
                ))
                .andExpect(status().isBadRequest());

        // assert that the password hash has not changed after the failed password change request
        assertEquals(originalHash, account.getPasswordHash());

        // verify that the repository's save method was never called, indicating that no changes were persisted
        verify(accountRepository, never()).save(any(UserAccountEntity.class));

        // perform a request to retrieve the authenticated user's information using the session from the failed
        // password change, and expect a 200 OK response
        mvc.perform(get("/api/auth/me").session(session)).andExpect(status().isOk());
    }

    @Test
    void changesPasswordAndInvalidatesEverySessionForTheAccount() throws Exception {

        // perform a login request to create a session for the current user
        MockHttpSession currentSession = login();

        // perform a login request to create another session for the same user, simulating multiple active sessions
        MockHttpSession otherSession = login();

        // retrieve the session information for the other session from the session registry
        SessionInformation otherSessionInfo = sessionRegistry.getSessionInformation(otherSession.getId());

        // assert that the other session information is not null and is not expired before the password change
        assertNotNull(otherSessionInfo);
        assertFalse(otherSessionInfo.isExpired());

        // perform a password change request with the correct current password and a new password, and expect a 204 No Content response
        mvc.perform(withCsrf(
                        passwordChange(PASSWORD),
                        currentSession
                ))
                .andExpect(status().isNoContent());

        // assert that the account's password hash has been updated to match the new password and no longer matches the old password
        assertTrue(passwordEncoder.matches(NEW_PASSWORD, account.getPasswordHash()));

        // assert that the account's password hash no longer matches the old password
        assertFalse(passwordEncoder.matches(PASSWORD, account.getPasswordHash()));

        // verify that the repository's save method was called to persist the password change
        verify(accountRepository).save(account);

        // assert that the current session is invalidated and the other session is expired after the password change
        assertTrue(currentSession.isInvalid());
        assertTrue(otherSessionInfo.isExpired());

        // the real session filter must refuse this expired session.
        mvc.perform(get("/api/auth/me").session(otherSession)).andExpect(status().isUnauthorized());

        // the old password must no longer authenticate.
        MockHttpSession freshSession = new MockHttpSession(context.getServletContext());

        // perform a login request with the old password and expect a 401 Unauthorized response
        mvc.perform(withCsrf(post("/api/auth/login"), freshSession)
                        .param("email", EMAIL)
                        .param("password", PASSWORD))
                .andExpect(status().isUnauthorized());

        // the new password must authenticate successfully.
        MockHttpSession newLogin = login(NEW_PASSWORD);

        // perform a request to retrieve the authenticated user's information using the session from the successful
        // login with the new password, and expect a 200 OK response
        mvc.perform(get("/api/auth/me").session(newLogin)).andExpect(status().isOk());
    }

    // helper method to perform a login request and return the authenticated session
    private MockHttpSession login() throws Exception {
        return login(PASSWORD);
    }

    // helper method to perform a login request with a specified password and return the authenticated session
    private MockHttpSession login(String password) throws Exception {
        MockHttpSession session = new MockHttpSession(context.getServletContext());

        MvcResult result = mvc.perform(
                        withCsrf(post("/api/auth/login"), session)
                                .param("email", EMAIL)
                                .param("password", password)
                )
                .andExpect(status().isNoContent())
                .andReturn();

        MockHttpSession authenticatedSession = (MockHttpSession) result.getRequest().getSession(false);

        assertNotNull(authenticatedSession);

        return authenticatedSession;
    }

    // helper method to create a password change request with the current and new passwords
    private MockHttpServletRequestBuilder passwordChange(String currentPassword) {
        return put("/api/auth/password")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                        {
                          "currentPassword": "%s",
                          "newPassword": "%s"
                        }
                        """.formatted(currentPassword, NEW_PASSWORD));
    }

    // helper method to add a CSRF token to a request using the provided session
    private MockHttpServletRequestBuilder withCsrf(MockHttpServletRequestBuilder request, MockHttpSession session) throws Exception {

        MvcResult result = mvc.perform(
                        get("/api/auth/csrf").session(session)
                )
                .andExpect(status().isOk())
                .andReturn();

        CsrfToken token = (CsrfToken) result.getRequest()
                .getAttribute(CsrfToken.class.getName());

        assertNotNull(token);

        return request
                .session(session)
                .header(token.getHeaderName(), token.getToken());
    }

    // test configuration class to set up the Spring context for the security tests
    @Configuration(proxyBeanMethods = false)
    @EnableWebMvc
    @Import({SecurityConfiguration.class, AccountUserDetailsService.class, UserAccountService.class, AuthController.class})
    static class TestConfig {

        @Bean
        UserAccountJpaRepository accountRepository() {
            return mock(UserAccountJpaRepository.class);
        }
    }
}