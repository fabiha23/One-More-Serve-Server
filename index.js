require("dotenv").config();
const express = require("express");
const cors = require("cors");
const app = express();
const http = require("http");
const { Server } = require("socket.io");
const server = http.createServer(app);
const jwt = require("jsonwebtoken");
const stripe = require("stripe")(process.env.STRIPE_SK_KEY);
const cookieParser = require("cookie-parser");
const port = process.env.PORT || 3000;
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");

const corsOptions = {
  origin: [
    "http://localhost:5173",
    "https://vermillion-cannoli-7d842b.netlify.app",
    "https://onemoreserve.netlify.app"
  ],
  credentials: true,
  optionSuccessStatus: 200,
};
const io = new Server(server, {
  cors: {
    origin: [
      "http://localhost:5173",
      "https://vermillion-cannoli-7d842b.netlify.app",
      "https://onemoreserve.netlify.app",
    ],
    credentials: true,
  },
});

io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

  // Join a room
  socket.on("joinRoom", ({ roomId }) => {
    socket.join(roomId);
    console.log(`Socket ${socket.id} joined room ${roomId}`);

    // Show all sockets in the room
    io.in(roomId).fetchSockets().then(sockets => {
      console.log(`Current sockets in room ${roomId}:`, sockets.map(s => s.id));
    });
  });

  // Handle sending messages
  socket.on("sendMessage", ({ roomId, message, from }) => {
    console.log("Message sent:", { roomId, message, from });
    io.to(roomId).emit("receiveMessage", { message, from });
  });

  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id);
  });
});


app.use(cors(corsOptions));
app.use(express.json());
app.use(cookieParser());

const verifyToken = async (req, res, next) => {
  const token = req.cookies?.token;

  if (!token) {
    return res.status(401).send({ message: "unauthorized access" });
  }
  jwt.verify(token, process.env.JWT_ACCESS_SECRET, (err, decoded) => {
    if (err) {
      console.log(err);
      return res.status(401).send({ message: "unauthorized access" });
    }
    req.user = decoded;
    next();
  });
};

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
    const roleRequestCollection = db.collection("roleRequest");
    const paymentCollection = db.collection("payment");
    const donationRequestCollection = db.collection("donationRequest");
    const favoriteCollection = db.collection("favorites");
    const reviewsCollection = db.collection("reviews");

    const verifyAdmin = async (req, res, next) => {
      const email = req?.user?.email;
      const user = await usersCollection.findOne({
        email,
      });
      // console.log(user?.role);
      if (!user || user?.role !== "admin")
        return res
          .status(403)
          .send({ message: "Admin only Actions!", role: user?.role });

      next();
    };
    const verifyRestaurant = async (req, res, next) => {
      const email = req?.user?.email;
      const user = await usersCollection.findOne({
        email,
      });
      // console.log(user?.role);
      if (!user || user?.role !== "restaurant")
        return res
          .status(403)
          .send({ message: "restaurant only Actions!", role: user?.role });

      next();
    };
    const verifyUser = async (req, res, next) => {
      const email = req?.user?.email;
      const user = await usersCollection.findOne({
        email,
      });
      // console.log(user?.role);
      if (!user || user?.role !== "user")
        return res
          .status(403)
          .send({ message: "user only Actions!", role: user?.role });

      next();
    };
    const verifyCharity = async (req, res, next) => {
      const email = req?.user?.email;
      const user = await usersCollection.findOne({
        email,
      });
      console.log(user?.role);
      if (!user || user?.role !== "charity")
        return res
          .status(403)
          .send({ message: "charity only Actions!", role: user?.role });

      next();
    };

    app.post("/jwt", async (req, res) => {
      const userData = req.body;
      const token = jwt.sign(userData, process.env.JWT_ACCESS_SECRET, {
        expiresIn: "365d",
      });
      res
        .cookie("token", token, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: process.env.NODE_ENV === "production" ? "none" : "strict",
        })
        .send({ success: true });
    });
    app.get("/logout", async (req, res) => {
      try {
        res
          .clearCookie("token", {
            maxAge: 0,
            secure: process.env.NODE_ENV === "production",
            sameSite: process.env.NODE_ENV === "production" ? "none" : "strict",
          })
          .send({ success: true });
      } catch (err) {
        res.status(500).send(err);
      }
    });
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

    app.get("/users", verifyToken, async (req, res) => {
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
    // Change User Role - PATCH /users/role/:id
    app.patch("/users/role", verifyToken, verifyAdmin, async (req, res) => {
      const email = req.query.email;
      const { role } = req.body;

      const allowedRoles = ["admin", "restaurant", "charity"];

      if (!email) {
        return res
          .status(400)
          .send({ message: "Email query parameter is required" });
      }

      if (!allowedRoles.includes(role)) {
        return res.status(400).send({ message: "Invalid role" });
      }

      try {
        const filter = { email };
        const updateDoc = { $set: { role } };

        const result = await usersCollection.updateOne(filter, updateDoc);

        if (result.matchedCount === 0) {
          return res.status(404).send({ message: "User not found" });
        }

        res.send({ message: "Role updated successfully" });
      } catch (error) {
        // console.error("Error updating role:", error);
        res.status(500).send({ message: "Error updating role" });
      }
    });

    app.delete("/users/:id", verifyToken, verifyAdmin, async (req, res) => {
      try {
        const id = req.params.id;
        const query = { _id: new ObjectId(id) };

        const result = await usersCollection.deleteOne(query);

        if (result.deletedCount === 1) {
          res.send({ message: "User deleted successfully" });
        } else {
          res.status(404).send({ message: "User not found" });
        }
      } catch (error) {
        // console.error("Error deleting user:", error);
        res.status(500).send({ message: "Failed to delete user" });
      }
    });

    //donations
    app.post("/donations", verifyToken, verifyRestaurant, async (req, res) => {
      const donation = req.body;
      const result = await donationCollection.insertOne(donation);
      res.send(result);
    });
    app.get("/donations", async (req, res) => {
      const { restaurantEmail, status, featured, page, limit } = req.query;
      const filter = {};

      if (restaurantEmail) {
        filter.restaurantEmail = restaurantEmail;
      }
      if (featured === "true") {
        filter.featured = true;
      }
      if (status) {
        if (Array.isArray(status)) {
          filter.status = { $in: status };
        } else {
          filter.status = status;
        }
      }

      try {
        const pageNum = parseInt(page) || 1;
        const limitNum = parseInt(limit) || 0; // if limit not given, return all
        const skip = (pageNum - 1) * limitNum;

        const cursor = donationCollection.find(filter);

        let donations;
        if (limitNum > 0) {
          donations = await cursor.skip(skip).limit(limitNum).toArray();
        } else {
          donations = await cursor.toArray(); // fallback: return all
        }

        const totalCount = await donationCollection.countDocuments(filter);

        res.send({
          totalCount,
          currentPage: pageNum,
          totalPages: limitNum > 0 ? Math.ceil(totalCount / limitNum) : 1,
          donations,
        });
      } catch (error) {
        res.status(500).send({ message: "Error fetching donations" });
      }
    });

    app.delete(
      "/donations/:id",
      verifyToken,
      verifyRestaurant,
      async (req, res) => {
        const id = req.params.id;
        const query = { _id: new ObjectId(id) };

        const result = await donationCollection.deleteOne(query);
        res.send(result);
      }
    );
    app.get("/donations/:id", async (req, res) => {
      const { id } = req.params;
      try {
        const donation = await donationCollection.findOne({
          _id: new ObjectId(id),
        });
        if (!donation) {
          return res.status(404).send({ message: "Donation not found" });
        }
        res.send(donation);
      } catch (error) {
        res
          .status(500)
          .send({ message: "Failed to fetch donation", error: error.message });
      }
    });

    app.put(
      "/donations/:id",
      verifyToken,
      verifyRestaurant,
      async (req, res) => {
        const { id } = req.params;
        const updatedDonation = req.body;

        const filter = { _id: new ObjectId(id) };
        const updatedDoc = {
          $set: updatedDonation,
        };
        const result = await donationCollection.updateOne(filter, updatedDoc);
        res.send(result);
      }
    );
    app.patch("/donations/status/:id", verifyToken, async (req, res) => {
      const donationId = req.params.id;
      const { status } = req.body;

      const allowedStatuses = [
        "verified",
        "rejected",
        "requested",
        "picked up",
      ];
      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({ message: "Invalid status" });
      }

      const filter = { _id: new ObjectId(donationId) };
      const updateDoc = { $set: { status } };

      const result = await donationCollection.updateOne(filter, updateDoc);

      if (result.matchedCount === 0) {
        return res.status(404).json({ message: "Donation not found" });
      }
      if (status === "picked up") {
        const updateRequest = await donationRequestCollection.updateMany(
          { donationId, status: "accepted" },
          { $set: { status: "picked up" } }
        );
      }

      res.json({ message: `Donation status updated to ${status}` });
    });

    app.patch(
      "/donations/feature/:id",
      verifyToken,
      verifyAdmin,
      async (req, res) => {
        const donationId = req.params.id;
        const { featured } = req.body;

        try {
          const result = await donationCollection.updateOne(
            { _id: new ObjectId(donationId) },
            { $set: { featured } }
          );

          if (result.matchedCount === 0) {
            return res.status(404).send({ message: "Donation not found" });
          }

          res.send({ message: "Donation featured successfully" });
        } catch (error) {
          res.status(500).send({ message: "Error featuring donation" });
        }
      }
    );
    app.get("/search-by-status", async (req, res) => {
      const { status, city } = req.query;
      const filter = {};
      // Handle statuses (can be one or multiple)
      if (status) {
        if (Array.isArray(status)) {
          filter.status = { $in: status };
        } else {
          filter.status = status;
        }
      }
      // City search with case-insensitive regex
      if (city) {
        filter.location = { $regex: city, $options: "i" };
      }
      // console.log("filter", filter);
      try {
        const result = await donationCollection.find(filter).toArray();
        res.send(result);
      } catch (err) {
        // console.error("Search Error:", err);
        res.status(500).send({ message: "Error searching donations" });
      }
    });

    //role reuqest
    app.post("/roleRequests", verifyToken, verifyUser, async (req, res) => {
      try {
        const roleRequest = req.body;
        roleRequest.status = "pending";
        roleRequest.createdAt = new Date();

        const result = await roleRequestCollection.insertOne(roleRequest);
        res.status(201).send({ insertedId: result.insertedId });
      } catch (error) {
        res.status(500).send({ message: "Failed to create role request" });
      }
    });
    app.get("/roleRequests", verifyToken, async (req, res) => {
      const { email } = req.query;
      const filter = {};
      if (email) {
        filter.email = email;
      }
      const result = await roleRequestCollection.find(filter).toArray();
      res.send(result);
    });
    app.patch(
      "/roleRequests/:id",
      verifyToken,
      verifyAdmin,
      async (req, res) => {
        const { id } = req.params;
        const { status } = req.body;

        const allowedStatuses = ["pending", "approved", "rejected"];
        if (!allowedStatuses.includes(status)) {
          return res.status(400).send({ message: "Invalid status value" });
        }

        try {
          const filter = { _id: new ObjectId(id) };
          const updateDoc = { $set: { status } };
          const result = await roleRequestCollection.updateOne(
            filter,
            updateDoc
          );

          if (result.matchedCount === 0) {
            return res.status(404).send({ message: "Role request not found" });
          }

          res.send({ message: "Role request updated successfully" });
        } catch (error) {
          // console.error("Error updating role request:", error);
          res.status(500).send({ message: "Failed to update role request" });
        }
      }
    );

    //payment
    app.post(
      "/create-payment-intent",
      verifyToken,
      verifyUser,
      async (req, res) => {
        const { amount, roleRequestId } = req.body;

        if (!amount) {
          return res.status(400).send({ message: "Amount is required" });
        }

        try {
          const paymentIntent = await stripe.paymentIntents.create({
            amount, // in cents
            currency: "usd",
            metadata: { roleRequestId: roleRequestId || "none" },
          });

          res.send({ clientSecret: paymentIntent.client_secret });
        } catch (error) {
          // console.error("Error creating payment intent:", error);
          res.status(500).send({ message: "Failed to create payment intent" });
        }
      }
    );
    app.post("/payments", verifyToken, verifyUser, async (req, res) => {
      try {
        const payment = req.body;
        payment.createdAt = new Date();

        const result = await paymentCollection.insertOne(payment);
        res.status(201).send({ insertedId: result.insertedId });
      } catch (error) {
        // console.error("Error saving payment:", error);
        res.status(500).send({ message: "Failed to save payment" });
      }
    });
    app.get("/payments", verifyToken, async (req, res) => {
      try {
        const { email, roleRequestId } = req.query;
        const filter = {};

        if (email) filter.email = email;
        if (roleRequestId) filter.roleRequestId = roleRequestId;

        const payments = await paymentCollection.find(filter).toArray();
        res.send(payments);
      } catch (error) {
        // console.error("Error fetching payments:", error);
        res.status(500).send({ message: "Failed to fetch payments" });
      }
    });
    //favorites
    app.post("/favorites", verifyToken, async (req, res) => {
      const favoriteData = req.body;
      const { userEmail, donationId } = favoriteData;

      // Prevent duplicates
      const existing = await favoriteCollection.findOne({
        userEmail,
        donationId,
      });
      if (existing) {
        return res.status(409).send({ message: "Already in favorites" });
      }

      const result = await favoriteCollection.insertOne(favoriteData);
      res.send(result);
    });
    app.get("/favorites", verifyToken, async (req, res) => {
      const email = req.query.email;
      const filter = {};
      if (email) {
        filter.userEmail = email;
      }

      const result = await favoriteCollection.find(filter).toArray();
      res.send(result);
    });
    app.delete("/favorites/:id", verifyToken, async (req, res) => {
      const { id } = req.params; // Get favorite document id from URL params

      if (!id) {
        return res.status(400).send({ message: "Favorite ID is required" });
      }

      try {
        const result = await favoriteCollection.deleteOne({
          _id: new ObjectId(id),
        });
        if (result.deletedCount === 1) {
          res.send({ message: "Favorite removed successfully" });
        } else {
          res.status(404).send({ message: "Favorite not found" });
        }
      } catch (error) {
        res.status(500).send({ message: "Error deleting favorite", error });
      }
    });
    //reviews
    app.post("/reviews", verifyToken, async (req, res) => {
      const review = req.body;
      review.createdAt = new Date(); // Optional timestamp

      try {
        const result = await reviewsCollection.insertOne(review);
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to add review", error });
      }
    });

    app.get("/reviews", verifyToken, verifyUser, async (req, res) => {
      const { email } = req.query;
      const filter = {};

      if (email) {
        filter.reviewerEmail = email;
      }

      const result = await reviewsCollection.find(filter).toArray();
      res.send(result);
    });
    // Express.js example route handler:

    app.get("/reviews/:donationId", verifyToken, async (req, res) => {
      const { donationId } = req.params;
      try {
        // Assuming you have a Review model with donationId field
        const reviews = await reviewsCollection
          .find({ donationId })
          .sort({ createdAt: -1 })
          .toArray();
        res.json(reviews);
      } catch (err) {
        res.status(500).json({ message: "Failed to fetch reviews" });
      }
    });
    app.delete("/reviews/:id", verifyToken, verifyUser, async (req, res) => {
      const { id } = req.params;

      try {
        const result = await reviewsCollection.deleteOne({
          _id: new ObjectId(id),
        });
        res.send(result);
      } catch (error) {
        // console.error("Error deleting review:", error);
        res.status(500).send({ message: "Failed to delete review" });
      }
    });

    //donation rqst
    app.post(
      "/donationRequests",
      verifyToken,
      verifyCharity,
      async (req, res) => {
        try {
          const donationRequest = req.body;

          // Add default status
          donationRequest.status = "pending";
          donationRequest.createdAt = new Date();

          const result = await donationRequestCollection.insertOne(
            donationRequest
          );
          res.status(201).send(result);
        } catch (error) {
          // console.error("Error creating donation request:", error);
          res
            .status(500)
            .send({ message: "Failed to create donation request" });
        }
      }
    );
    app.get("/donationRequests", async (req, res) => {
      const { donationId, charityEmail, status } = req.query;
      const filter = {};

      if (donationId) filter.donationId = donationId;
      if (charityEmail) filter.charityEmail = charityEmail;

      if (status) {
        if (Array.isArray(status)) {
          // Multiple status values: ?status=accepted&status=Picked%20Up
          filter.status = { $in: status };
        } else {
          // Single status value
          filter.status = status;
        }
      }

      try {
        const donationRequests = await donationRequestCollection
          .find(filter)
          .sort({ createdAt: -1 })
          .toArray();
        res.send(donationRequests);
      } catch (error) {
        // console.error("Error fetching donation requests:", error);
        res.status(500).json({ message: "Internal server error" });
      }
    });

    app.patch(
      "/donationRequests/:id",
      verifyToken,
      verifyRestaurant,
      async (req, res) => {
        const id = req.params.id;
        const { status } = req.body;

        try {
          // Step 1: Find the request to get the donationId
          const request = await donationRequestCollection.findOne({
            _id: new ObjectId(id),
          });

          if (!request) {
            return res.status(404).send({ message: "Request not found" });
          }

          const donationId = request.donationId;

          // Step 2: Update the selected request's status
          const updateCurrent = await donationRequestCollection.updateOne(
            { _id: new ObjectId(id) },
            { $set: { status } }
          );

          // Step 3: If accepted, reject all other requests for the same donation
          let updateOthers = { modifiedCount: 0 };
          if (status === "accepted") {
            updateOthers = await donationRequestCollection.updateMany(
              {
                donationId: donationId,
                _id: { $ne: new ObjectId(id) }, // not the current request
              },
              {
                $set: { status: "rejected" },
              }
            );
          }

          res.send({
            message: "Request updated",
            updated: updateCurrent.modifiedCount,
            rejectedOthers: updateOthers.modifiedCount,
          });
        } catch (error) {
          console.error("Error updating request:", error);
          res.status(500).send({ message: "Internal Server Error" });
        }
      }
    );
    app.delete("/donationRequests/:id", verifyToken, async (req, res) => {
      const id = req.params.id;

      try {
        // Find the request to get the related donationId
        const request = await donationRequestCollection.findOne({
          _id: new ObjectId(id),
        });

        if (!request) {
          return res
            .status(404)
            .send({ success: false, message: "Request not found" });
        }

        const donationId = request.donationId;

        // Delete the request
        const result = await donationRequestCollection.deleteOne({
          _id: new ObjectId(id),
        });

        if (result.deletedCount !== 1) {
          return res
            .status(404)
            .send({ success: false, message: "Failed to delete request" });
        }

        // Check if there are other pending/accepted requests for this donation
        const activeRequests = await donationRequestCollection.countDocuments({
          donationId,
          status: { $in: ["pending", "accepted"] },
        });

        if (activeRequests === 0) {
          // Update the donation status back to "verified"
          await donationCollection.updateOne(
            { _id: new ObjectId(donationId) },
            { $set: { status: "verified" } }
          );
        }

        res.send({ success: true, message: "Request cancelled successfully" });
      } catch (error) {
        // console.error("Delete error:", error);
        res
          .status(500)
          .send({ success: false, message: "Internal server error" });
      }
    });

    //ping
    // await client.db("admin").command({ ping: 1 });
    // console.log(
    //   "Pinged your deployment. You successfully connected to MongoDB!"
    // );
  } finally {
  }
}
run().catch(console.dir);

app.get("/", (req, res) => {
  res.send("onemoreserve starting");
});

server.listen(port, () => {
  console.log(`onemoreserve listening on port ${port}`);
});
