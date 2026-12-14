'use strict';
module.exports = {
  ...require('./http'),
  jwt: require('./jwt'),
  password: require('./password'),
  v: require('./validate'),
  ...require('./db'),
  ...require('./client'),
  env: (name, fallback) => process.env[name] ?? fallback,
  now: () => new Date().toISOString(),
};
