require('dotenv').config();

const amqp = require('amqplib');

const queueName = 'orders.created';
const rabbitmqUrl = process.env.RABBITMQ_URL || 'amqp://localhost:5672';

async function startWorker() {
  const connection = await amqp.connect(rabbitmqUrl);
  const channel = await connection.createChannel();

  await channel.assertQueue(queueName, { durable: true });
  await channel.prefetch(1);

  console.log(`Order worker is listening on "${queueName}".`);

  await channel.consume(queueName, (message) => {
    if (!message) return;

    try {
      const order = JSON.parse(message.content.toString());
      console.log(`Processed order #${order.orderId} for ${order.customerName} ($${order.total}).`);
      channel.ack(message);
    } catch (error) {
      console.error('Could not process an order message:', error);
      channel.nack(message, false, false);
    }
  });

  const closeWorker = async () => {
    await channel.close();
    await connection.close();
    process.exit(0);
  };

  process.once('SIGINT', closeWorker);
  process.once('SIGTERM', closeWorker);
}

startWorker().catch((error) => {
  console.error('Order worker could not start:', error);
  process.exitCode = 1;
});
