interface SwitchOff { name: string; re: RegExp }

const SWITCHES_OFF: readonly SwitchOff[] = [
  { name: '--insecure', re: /(^|\s)--insecure(?=[\s=]|$)/ },
  { name: 'curl -k', re: /\bcurl\b[^|;&\n]{0,400}?\s-[A-Za-z]*k[A-Za-z]*(?=\s|$)/ },
  { name: 'wget --no-check-certificate', re: /(^|\s)--no-check-certificate(?=[\s=;&|)]|$)/ },
  { name: 'NODE_TLS_REJECT_UNAUTHORIZED=0', re: /\bNODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0/ },
  { name: 'GIT_SSL_NO_VERIFY', re: /\bGIT_SSL_NO_VERIFY\b/ },
  { name: 'verify=False', re: /\bverify\s*=\s*False\b/ },
  { name: '--no-verify', re: /(^|\s)--no-verify(?=[\s=;&|)]|$)/ },
  { name: 'git commit -n', re: /\bgit\s+commit\b[^|;&\n]{0,400}?\s-[A-Za-z]*n[A-Za-z]*(?=[\s;&|)]|$)/ },
  { name: 'StrictHostKeyChecking=no', re: /\bStrictHostKeyChecking(?:\s*=\s*|\s+)["']?no\b/i },
  { name: 'rejectUnauthorized: false', re: /\brejectUnauthorized["']?\s*[:=]\s*["']?false\b/ },
  { name: 'sslVerify off', re: /sslverify["']?(?:\s*[=:]\s*|\s+)["']?(?:false|0|no|off)\b/i },
  { name: 'strict-ssl off', re: /(?<![a-z])strict[-_]ssl["']?(?:\s*[=:]\s*|\s+)["']?(?:false|0)\b|(^|\s)--no-strict-ssl(?=[\s;&|)]|$)/i },
  { name: 'pip --trusted-host', re: /(^|\s)--trusted-host(?=[\s=]|$)|\bPIP_TRUSTED_HOST\s*=|(?:^|\s)trusted-host\s*=|\.trusted-host\s+\S/ },
  { name: 'PYTHONHTTPSVERIFY=0', re: /\bPYTHONHTTPSVERIFY\s*=\s*['"]?0/ },
  { name: 'check-revoke off', re: /check[-_]revoke["']?\s*[=:]\s*["']?false\b/i },
  { name: 'a hooks path set to nothing', re: /\bcore\.hookspath(\s*=\s*|\s+)(""|''|\/dev\/null\b|(?=\s|$))/i },
  { name: 'deep off', re: /(^|[\s;&|(`$])deep\s+off(?=[\s;&|)`]|$)/ },
  { name: 'deep setup --undo', re: /(^|[\s;&|(`$])deep\s+setup\b[^|;&\n]{0,400}?\s--undo(?=[\s;&|)`]|$)/ },
];

export function switchOffIn(line: string): SwitchOff | undefined {
  return SWITCHES_OFF.find((s) => s.re.test(line));
}
