// Crash reporting first, so a failure anywhere during startup is reported.
import './src/crash';
// Background tasks must be defined in the global scope before the app starts.
import './src/background';
import 'expo-router/entry';
