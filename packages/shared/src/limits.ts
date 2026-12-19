/** Hard platform limits shared by the web backend and the Judge Worker. */
export const LIMITS = {
  maxSourceBytes: 64 * 1024,
  maxStdinBytes: 1024 * 1024,
  maxTestInputBytes: 2 * 1024 * 1024,
  maxTestsPerJob: 100,
  maxTotalTestBytes: 16 * 1024 * 1024,
  minTimeLimitMs: 250,
  maxTimeLimitMs: 10_000,
  minMemoryLimitMb: 32,
  maxMemoryLimitMb: 1024,
  defaultOutputLimitKb: 256,
  maxOutputLimitKb: 1024,
  compileTimeoutMs: 20_000,
  /** stdout/stderr returned to the web app per test (bytes). */
  maxReturnedStreamBytes: 64 * 1024,
} as const;

export const LANGUAGES = ["CPP", "PYTHON"] as const;
export type LanguageCode = (typeof LANGUAGES)[number];

export const DIFFICULTIES = ["EASY", "MEDIUM", "HARD"] as const;
export type DifficultyCode = (typeof DIFFICULTIES)[number];

export const STARTER_CODE: Record<LanguageCode, string> = {
  CPP: `#include <iostream>
using namespace std;

int main() {
    // Write your solution here
    return 0;
}
`,
  PYTHON: `def main():
    # Write your solution here
    pass

if __name__ == "__main__":
    main()
`,
};
