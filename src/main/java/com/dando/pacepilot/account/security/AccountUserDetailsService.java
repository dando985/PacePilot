package com.dando.pacepilot.account.security;

import com.dando.pacepilot.account.persistence.UserAccountEntity;
import com.dando.pacepilot.account.persistence.UserAccountJpaRepository;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

// supplies an account's stored credentials to Spring Security for login authentication
// Spring's authentication provider calls this service then checks the submitted password against the returned hash
@Service
public class AccountUserDetailsService implements UserDetailsService {

    // needed for account credential lookup in the database
    private final UserAccountJpaRepository accountRepository;

    public AccountUserDetailsService(UserAccountJpaRepository accountRepository) {
        this.accountRepository = accountRepository;
    }

    @Override
    @Transactional(readOnly = true)
    public UserDetails loadUserByUsername(String email) throws UsernameNotFoundException {

        if (email == null || email.isBlank()) {
            throw new UsernameNotFoundException("Invalid email or password.");
        }

        UserAccountEntity account = accountRepository
                .findByEmailIgnoreCase(email.strip())
                .orElseThrow(() -> new UsernameNotFoundException("Invalid email."));

        // builds Spring Security object to represent existing account, which is compared against submitted login credentials
        return new AccountPrincipal(account);
    }

    public static final class AccountPrincipal extends User {

        private static final long serialVersionUID = 1L;

        private final UUID accountId;

        private AccountPrincipal(UserAccountEntity account) {
            super(account.getEmail(), account.getPasswordHash(), List.of(new SimpleGrantedAuthority("ROLE_USER")));
            this.accountId = account.getId();
        }

        public UUID getAccountId() {
            return accountId;
        }
    }
}