import mongoose from 'mongoose';

let memoryServer = null;

export async function connectDb() {
  const uri = process.env.MONGO_URI;

  if (!uri || process.env.USE_MEMORY_DB === '1') {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create({ instance: { dbName: 'crypto_planet' } });
    const memUri = memoryServer.getUri();
    await mongoose.connect(memUri);
    console.log('[db] connected to in-memory MongoDB');
    return { uri: memUri, memory: true };
  }

  await mongoose.connect(uri);
  console.log('[db] connected to MongoDB');
  return { uri, memory: false };
}

export async function disconnectDb() {
  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
}
