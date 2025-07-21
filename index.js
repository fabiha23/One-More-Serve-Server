require("dotenv").config();
const express = require("express");
const cors = require("cors");
const app = express();
// const jwt = require('jsonwebtoken');
const port = process.env.PORT || 3000;
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");

app.use(cors());
app.use(express.json());

const client = new MongoClient(process.env.MONGODB_URI, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    const db = client.db("oneMoreServe"); // database name
    const usersCollection = db.collection("users");
    const donationCollection = db.collection("donations");

    //users
    app.post("/users", async (req, res) => {
      const email = req.body.email;
      const userExists = await usersCollection.findOne({ email });
      if (userExists) {
        // update last log in
        return res
          .status(200)
          .send({ message: "User already exists", inserted: false });
      }
      const user = req.body;
      const result = await usersCollection.insertOne(user);
      res.send(result);
    });

    app.get("/users", async (req, res) => {
      const { email } = req.query;
      const filter = {};
      if (email) {
        filter.email = email;
      }
      const result = await usersCollection.find(filter).toArray();
      res.send(result);
    });

    app.get("/users/role/:email", async (req, res) => {
      const email = req.params.email;
      const result = await usersCollection.findOne({ email });
      if (!result) return res.status(404).send({ message: "User Not Found." });
      res.send({ role: result?.role });
    });

    //donations
    app.post("/donations", async (req, res) => {
      const donation = req.body;
      const result = await donationCollection.insertOne(donation);
      res.send(result);
    });
    app.get("/donations", async (req, res) => {
        const {restaurantEmail}=req.query;
        const filter={};
        if(restaurantEmail){
            filter.restaurantEmail=restaurantEmail
        }
      const result = await donationCollection.find(filter).toArray();
      res.send(result);
    });
    app.delete("/donations/:id", async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };

      const result = await donationCollection.deleteOne(query);
    });
    app.put('/donations/:id', async (req, res) => {
      const { id } = req.params
      const updatedDonation = req.body;

      const filter = { _id: new ObjectId(id) }
      const updatedDoc = {
        $set: updatedDonation
      }
      const result = await donationCollection.updateOne(filter, updatedDoc)
      res.send(result)
    })

    await client.db("admin").command({ ping: 1 });
    console.log(
      "Pinged your deployment. You successfully connected to MongoDB!"
    );
  } finally {
  }
}
run().catch(console.dir);

app.get("/", (req, res) => {
  res.send("onemoreserve starting");
});

app.listen(port, () => {
  console.log(`onemoreserve listening on port ${port}`);
});
