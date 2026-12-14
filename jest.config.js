module.exports = {
  preset: '@react-native/jest-preset',
  // A cold React Native transform can take more than 5s on a small CI worker.
  testTimeout: 15000,
  testMatch: ['**/__tests__/**/*.test.ts'],
  modulePathIgnorePatterns: ['<rootDir>/android/'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|marked|marked-cjk-friendly)/)',
  ],
};
