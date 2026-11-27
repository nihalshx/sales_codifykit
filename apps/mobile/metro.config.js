// Expo's default Metro config already understands pnpm/yarn monorepos.
const { getDefaultConfig } = require('expo/metro-config');

module.exports = getDefaultConfig(__dirname);
