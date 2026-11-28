// Imported first in index.ts so errors anywhere in startup are reported.
import { installCrashReporter } from './report';

installCrashReporter();
