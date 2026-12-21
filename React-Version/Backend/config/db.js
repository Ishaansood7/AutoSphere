const mongoose = require('mongoose');

function toBoundedInt(raw, fallback, min, max) {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(parsed)));
}

function getMongoPoolOptions() {
  const maxPoolSize = toBoundedInt(process.env.MONGO_MAX_POOL_SIZE, 20, 2, 100);
  const minPoolSize = toBoundedInt(process.env.MONGO_MIN_POOL_SIZE, 2, 0, maxPoolSize);
  const serverSelectionTimeoutMS = toBoundedInt(
    process.env.MONGO_SERVER_SELECTION_TIMEOUT_MS,
    5000,
    1000,
    30000
  );
  const socketTimeoutMS = toBoundedInt(process.env.MONGO_SOCKET_TIMEOUT_MS, 45000, 5000, 120000);

  return {
    maxPoolSize,
    minPoolSize,
    serverSelectionTimeoutMS,
    socketTimeoutMS,
  };
}

const connectDB = async () => {
  try {
    if (!process.env.MONGO_URI) {
      throw new Error('MONGO_URI is missing in Backend/.env');
    }

    await mongoose.connect(process.env.MONGO_URI, getMongoPoolOptions());

    console.log('MongoDB Connected Successfully');
    console.log('Database:', mongoose.connection.name);
  } catch (error) {
    console.error('MongoDB Connection Failed:', error);
    process.exit(1);
  }
};

const closeDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close(false);
  }
};

module.exports = connectDB;
module.exports.connectDB = connectDB;
module.exports.closeDB = closeDB;
module.exports.getMongoPoolOptions = getMongoPoolOptions;
