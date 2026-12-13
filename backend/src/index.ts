import app from './app';
import { startWebinarReminders } from './services/webinarReminders.service';
import { initializeForumPush, startForumPushWorker } from './services/forumPush.service';

const PORT = process.env.PORT || 5001;

async function start() {
  await initializeForumPush();
  app.listen(PORT, () => {
    console.log(`Iceberg X OS Server is running on port ${PORT}`);
    startWebinarReminders();
    startForumPushWorker();
  });
}

void start();
