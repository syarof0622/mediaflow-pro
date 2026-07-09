# Server Security Hardening Guide (Static Hosting)

This document outlines the necessary server-level and DNS security configurations required to achieve a top-tier security rating for MediaFlow Pro when deployed as a static React application (e.g., on cPanel, Apache, LiteSpeed).

The application bundle includes an `.htaccess` file that handles Content-Security-Policy, HSTS, X-Frame-Options, SPA Fallbacks, and HTTP-to-HTTPS redirection at the application directory level. However, fundamental transport layer security and email spoofing protections must be configured manually at the hosting/DNS level.

## 1. Web Server Configuration (cPanel / Apache)
- **Force HTTPS Redirect**: Enable "Force HTTPS Redirect" globally in your cPanel.
- **Port 80 Restrictions**: Ensure that HTTP Port 80 is strictly used only for redirecting traffic to Port 443 (HTTPS) and does not serve the application content directly.

## 2. TLS/SSL Version Configuration
Using outdated versions of SSL/TLS exposes your domain to known vulnerabilities (e.g., POODLE).
- **Disable**: SSLv2, SSLv3, TLS 1.0, and TLS 1.1.
- **Enable Only**: TLS 1.2 and TLS 1.3.

*Note: In cPanel/WHM, this can be configured under **Apache Configuration** -> **Global Configuration** -> **SSL/TLS Protocols**.*

## 3. Strong Cipher Suites
Weak cipher suites can be compromised. You must enforce the use of modern, strong ciphers.
- **Disable Weak Ciphers**: RC4, 3DES, NULL, EXPORT, anonymous ciphers, and weak CBC suites.
- **Enable Modern Ciphers**: Use suites based on ECDHE, AES-GCM, or CHACHA20-POLY1305.

## 4. DNS Security Records
To prevent your domain from being spoofed and to authorize certificate issuance, add the following DNS records via your domain registrar or cPanel Zone Editor:

### SPF (Sender Policy Framework)
Prevents email spoofing by specifying which mail servers are authorized to send email on behalf of your domain.
- **If domain is NOT used for email:**
  `@   IN  TXT "v=spf1 -all"`
- **If using Google Workspace:**
  `@   IN  TXT "v=spf1 include:_spf.google.com ~all"`

### DMARC (Domain-based Message Authentication, Reporting, and Conformance)
Protects against direct domain spoofing.
- **DMARC Monitoring Record:**
  `_dmarc   IN  TXT "v=DMARC1; p=none; rua=mailto:admin@example.com; adkim=s; aspf=s; pct=100"`

### CAA (Certificate Authority Authorization)
Prevents unauthorized Certificate Authorities from issuing certificates for your domain.
- **For Let's Encrypt:**
  ```text
  @   IN  CAA 0 issue "letsencrypt.org"
  @   IN  CAA 0 iodef "mailto:admin@example.com"
  ```
*Note: Adjust the CAA issue string if you use Sectigo, DigiCert, or another CA.*

## 5. Alternative: Cloudflare
If your shared hosting provider does not give you access to modify TLS policies or cipher suites, we highly recommend routing your domain through **Cloudflare**. 
- Cloudflare automatically enforces strong modern cipher suites.
- You can strictly set the **Minimum TLS Version** to TLS 1.2 in the Cloudflare SSL/TLS Edge Certificates dashboard.
