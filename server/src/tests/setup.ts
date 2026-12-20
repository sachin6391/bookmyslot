import "dotenv/config"; // lets a local .env set MONGOMS_SYSTEM_BINARY for tests
// Runs before every test file, before app modules are imported.
process.env.NODE_ENV = 'test';
process.env.MONGO_URI ??= 'mongodb://placeholder/test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-that-is-long-enough-123456';
process.env.RAZORPAY_KEY_ID = 'rzp_test_dummy';
process.env.RAZORPAY_KEY_SECRET = 'test_key_secret';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret';
