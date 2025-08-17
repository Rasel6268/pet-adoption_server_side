const express = require("express");
const cors = require("cors");
const app = express();
const port = process.env.POST || 5000;
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const jwt = require("jsonwebtoken");
const cookieParser = require("cookie-parser");

require("dotenv").config();

const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);

//middleware

app.use(
  cors({
    origin: ['https://pawfect-homes.web.app'],
    credentials: true,
  })
);
app.use(express.json());
app.use(cookieParser());

app.get("/", (req, res) => {
  res.send("this is server side");
});

const uri = `mongodb+srv://${process.env.DB_USER_NAME}:${process.env.DB_PASS}@webdevwithraseldb.abql54r.mongodb.net/?retryWrites=true&w=majority&appName=WebDevWithRaselDB`;

// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  const database = client.db("pet_adaptionDB");
  const userCollection = database.collection("user");
  const petCollection = database.collection("pets");
  const campaignCollection = database.collection("donation_campaign");
  const petAdoptionRequestCollection =
    database.collection("petAdoptionRequest");
  const peymentCollection = database.collection("allpeyment");

  const verifyJWT = (req, res, next) => {
    const { token } = req.cookies;
    if (!token) {
      return res.status(401).send({ message: "Unauthorized: No token" });
    }
    jwt.verify(token, process.env.JWT_SECRET_CODE, (err, decoded) => {
      if (err) {
        return res.status(403).send({ message: "Forbidden: Invalid token" });
      }
      req.decoded = decoded;
      next();
    });
  };
  const verifyAdmin = async (req, res, next) => {
    const email = req.decoded?.email;

    if (!email) {
      return res
        .status(401)
        .send({ message: "Unauthorized: No email found in token" });
    }

    const user = await userCollection.findOne({ email });

    if (!user || user.role !== "admin") {
      return res.status(403).send({ message: "Forbidden Access" });
    }

    next();
  };
  try {
    //strip payment intent
    app.post("/create-payment-intent", async (req, res) => {
      const { amount } = req.body;

      try {
        const paymentIntent = await stripe.paymentIntents.create({
          amount: parseInt(amount), //
          currency: "usd",
          payment_method_types: ["card"],
        });

        res.json({ clientSecret: paymentIntent.client_secret });
      } catch (error) {
        console.error("Stripe error:", error);
        res.status(500).json({ error: error.message });
      }
    });
    //store peyment

    app.post("/store_payment", async (req, res) => {
      const {
        donationId,
        donerName,
        pet,
        email,
        amount,
        transactionsId,
        payment_method,
      } = req.body;

      const filter = {
        _id: new ObjectId(donationId),
      };

      const updateDoc = {
        $inc: {
          donatedAmount: parseFloat(amount),
        },
      };

      try {
        await campaignCollection.updateOne(filter, updateDoc);

        const paymentData = {
          donationId,
          donerName,
          pet,
          email,
          amount: parseFloat(amount),
          transactionsId,
          payment_method,
          donation_at: new Date(),
          donation_at_string: new Date().toISOString(),
        };

        const result = await peymentCollection.insertOne(paymentData);

        if (result.insertedId) {
          res.send({
            paymentId: result.insertedId,
            message: "🎉 Donation recorded successfully!",
          });
        } else {
          res.status(500).send({ message: "Failed to save payment." });
        }
      } catch (error) {
        console.error("Store payment error:", error.message);
        res
          .status(500)
          .send({ message: "Something went wrong.", error: error.message });
      }
    });
    app.patch("/pets/:id/adopt", async (req, res) => {
      const { id } = req.params;

      try {
        const result = await petCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { adopted: true } }
        );

        if (result.modifiedCount === 0) {
          return res
            .status(404)
            .json({ message: "Pet not found or already adopted." });
        }

        res
          .status(200)
          .json({ message: "Pet marked as adopted successfully." });
      } catch (error) {
        console.error("Error updating pet status:", error);
        res.status(500).json({ message: "Internal Server Error" });
      }
    });
    app.get("/related-donations/:id", async (req, res) => {
      const { id } = req.params;

      try {
        const mainDonation = await campaignCollection.findOne({
          _id: new ObjectId(id),
        });

        if (!mainDonation) {
          return res.status(404).send({ message: "Donation not found" });
        }

        const related = await campaignCollection
          .find({
            _id: { $ne: new ObjectId(id) },
            status: "unpaused",
            petName: { $ne: null },
          })
          .limit(3)
          .toArray();

        res.send(related);
      } catch (error) {
        console.error("Error getting related donations:", error);
        res.status(500).send({ message: "Something went wrong" });
      }
    });

    app.get("/mydonations", async (req, res) => {
      const { email } = req.query;
      const filter = {
        email,
      };
      const result = await peymentCollection.find(filter).toArray();
      res.send(result);
    });
    app.get("/alldonations", verifyJWT, verifyAdmin, async (req, res) => {
      const result = await peymentCollection.find().toArray();
      res.send(result);
    });
    app.post("/jwt", async (req, res) => {
      const { email } = req.body;
      const token = jwt.sign({ email }, process.env.JWT_SECRET_CODE, {
        expiresIn: "1d",
      });
      res.cookie("token", token, {
        httpOnly: true,
        secure: true,
        sameSite: "None",
      });
      res.status(200).send({ success: true, token });
    });
    //store user
    app.post("/user_store", async (req, res) => {
      const userinfo = req.body;
      const email = userinfo.email;
      const filter = {
        email,
      };
      const userExisit = await userCollection.findOne(filter);
      if (userExisit) {
        return res.send({ message: "user Already Store" });
      }
      const userRes = await userCollection.insertOne(userinfo);
      res.status(201).send(userRes);
    });
    app.patch("/update-profile", async(req,res) =>{
      const {photoURL,name,phoneNumber,address} = req.body
      const {email} = req.query
      const filter = {
        email
      }
      const updateDoc = {
        $set: {
          Image: photoURL,
          name: name,
          phoneNumber: phoneNumber,
          address: address,
          update_date: new Date().toISOString()
          
        }
      }
      console.log(updateDoc)
      const userInfo = await userCollection.updateOne(filter,updateDoc)
      res.status(200).send(userInfo)
    })

    app.get("/alluser", async (req, res) => {
      const userRes = await userCollection.find().toArray();
      res.status(200).send(userRes);
    });
    app.get('/user',async(req,res)=>{
      const {email} = req.query
      const doc = {
        email
      }
      const result = await userCollection.findOne(doc)
      res.send(result)
    })
    app.get("/userRole", async (req, res) => {
      const email = req.query.email;
      const filter = {
        email: email,
      };
      const user = await userCollection.findOne(filter);
      res.send(user);
    });
    app.post("/add-pet", async (req, res) => {
      const petInfo = req.body;
      const result = await petCollection.insertOne(petInfo);
      res.status(201).send(result);
    });
    app.get("/not_adoptpet", async (req, res) => {
      try {
        const { search = "", category = "", page = 1, limit = 10 } = req.query;
        const query = { adopted: false };

        if (search) {
          query.name = { $regex: search, $options: "i" };
        }
        if (category) {
          query["category.value"] = category;
        }

        const skip = (parseInt(page) - 1) * parseInt(limit);
        const total = await petCollection.countDocuments(query);

        const pets = await petCollection
          .find(query)
          .sort({ created_at: -1 })
          .skip(skip)
          .limit(parseInt(limit))
          .toArray();

        res.send({
          success: true,
          data: pets,
          total,
          page: parseInt(page),
          totalPages: Math.ceil(total / limit),
        });
      } catch (error) {
        console.error("Error fetching pets:", error);
        res
          .status(500)
          .send({ success: false, message: "Internal server error" });
      }
    });
    app.get("/all-pet", async (req, res) => {
      const all_pet = await petCollection.find().toArray();
      res.send(all_pet);
    });
    app.get("/pet_details/:id", async (req, res) => {
      const { id } = req.params;
      const filter = {
        _id: new ObjectId(id),
      };
      const detailsRes = await petCollection.findOne(filter);
      res.send(detailsRes);
    });
    app.delete("/pet/:id", verifyJWT, async (req, res) => {
      const { id } = req.params;

      const result = await petCollection.deleteOne({ _id: new ObjectId(id) });

      if (result.deletedCount > 0) {
        return res.send({
          success: true,
          deletedCount: result.deletedCount,
          message: "Pet deleted successfully.",
        });
      } else {
        return res.status(404).send({
          success: false,
          message: "Pet not found.",
        });
      }
    });
    app.get("/mypet", verifyJWT, async (req, res) => {
      const { email } = req.query;
      const decodedEmail = req.decoded?.email;
      if (decodedEmail !== email) {
        return res.status(403).send({ message: "Forbidden: Email mismatch" });
      }
      const filter = {
        addedBy: email,
      };
      const mypet = await petCollection
        .find(filter)
        .sort({ created_at: -1 })
        .toArray();
      res.send(mypet);
    });
    app.put("/update_pet/:id", async (req, res) => {
      const { id } = req.params;
      const updatedData = req.body;

      const filter = { _id: new ObjectId(id) };
      const updateDoc = {
        $set: {
          name: updatedData.name,
          age: updatedData.age,
          category: updatedData.category,
          location: updatedData.location,
          shortDescription: updatedData.shortDescription,
          longDescription: updatedData.longDescription,
          image: updatedData.image,
          update_by: updatedData.update_by,
          update_at: updatedData.update_at,
        },
      };

      const result = await petCollection.updateOne(filter, updateDoc);

      res.send(result);
    });

    app.delete("/delete_pet/:id", verifyJWT, async (req, res) => {
      try {
        const { id } = req.params;
        const result = await petCollection.deleteOne({
          _id: new ObjectId(id),
        });

        if (result.deletedCount > 0) {
          res.send({
            success: true,
            message: "Pet campaign deleted successfully.",
          });
        } else {
          res
            .status(404)
            .send({ success: false, message: "Campaign not found." });
        }
      } catch (error) {
        console.error("Error deleting pet:", error);
        res
          .status(500)
          .send({ success: false, message: "Internal server error" });
      }
    });

    app.post("/create_donation_campaign", async (req, res) => {
      const campaignInfo = req.body;

      const campaignRes = await campaignCollection.insertOne(campaignInfo);
      res.status(201).send(campaignRes);
    });
    app.get("/mycampaign", async (req, res) => {
      const { email } = req.query;
      const filter = {
        createdBy: email,
      };
      const result = await campaignCollection.find(filter).toArray();
      res.status(200).send(result);
    });
    app.get("/detailsCampaign/:id", async (req, res) => {
      const { id } = req.params;
      const filter = {
        _id: new ObjectId(id),
      };
      const detailsCampaign = await campaignCollection.findOne(filter);
      res.send(detailsCampaign);
    });
    app.put("/edit_campaign/:id", async (req, res) => {
      try {
        const { id } = req.params;
        const updatedData = req.body;

        const filter = { _id: new ObjectId(id) };
        const updateDoc = {
          $set: {
            petName: updatedData.petName,
            imageUrl: updatedData.imageUrl,
            maxDonation: parseFloat(updatedData.maxDonation),
            lastDate: updatedData.lastDate,
            shortDescription: updatedData.shortDescription,
            longDescription: updatedData.longDescription,
            updatedBy: updatedData.updatedBy,
            updated_at: updatedData.updated_at,
          },
        };

        const result = await campaignCollection.updateOne(filter, updateDoc);

        if (result.modifiedCount > 0) {
          res.send({ success: true, message: "Campaign updated successfully" });
        } else {
          res.status(404).send({
            success: false,
            message: "No changes made or campaign not found",
          });
        }
      } catch (error) {
        console.error("Error updating campaign:", error);
        res
          .status(500)
          .send({ success: false, message: "Internal Server Error" });
      }
    });

    app.patch("/update_campaign_status/:id", async (req, res) => {
      const { id } = req.params;
      const { status } = req.body;

      const result = await campaignCollection.updateOne(
        { _id: new ObjectId(id) },
        { $set: { status: status } }
      );
      res.send(result);
    });
    app.get("/campaign_donors/:id", async (req, res) => {
      const campaignId = req.params.id;

      const filter = {
        donationId: campaignId,
      };

      await peymentCollection.find(filter).toArray();
    });
    app.delete("/donations/:id/refund", async (req, res) => {
      try {
        const { id } = req.params;

        // Step 1: Get the donation info from peymentCollection
        const filter = { _id: new ObjectId(id) };
        const donation = await peymentCollection.findOne(filter);

        if (!donation) {
          return res
            .status(404)
            .json({ success: false, message: "Donation not found" });
        }

        // Step 2: Decrease the donated amount from the campaign
        const updateResult = await campaignCollection.updateOne(
          { _id: new ObjectId(donation.donationId) },
          { $inc: { donatedAmount: -donation.amount } }
        );

        // Step 3: Delete the donation entry
        await peymentCollection.deleteOne(filter);

        res.json({
          success: true,
          message: "Refund processed successfully",
        });
      } catch (error) {
        console.error("Refund error:", error);
        res.status(500).json({
          success: false,
          message: "An error occurred while processing the refund",
        });
      }
    });
    app.get("/allcampaign", async (req, res) => {
      const page = parseInt(req.query.page) || 1;
      const limit = parseInt(req.query.limit) || 8;

      const campaigns = await campaignCollection
        .find({})
        .sort({ created_at: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray();

      res.send(campaigns);
    });
    app.get("/all_donation_campaign", async (req, res) => {
      const campaign = await campaignCollection.find().toArray();
      res.send(campaign);
    });
    app.delete("/delete_campaign/:id", async (req, res) => {
      const { id } = req.params;
      const result = await campaignCollection.deleteOne({
        _id: new ObjectId(id),
      });
      res.send(result);
    });
    app.get("/donation_details/:id", async (req, res) => {
      const { id } = req.params;
      const filter = {
        _id: new ObjectId(id),
      };
      const result = await campaignCollection.findOne(filter);
      res.status(200).send(result);
    });

    app.get("/all-pet", verifyJWT, verifyAdmin, async (req, res) => {
      const allpet = await petCollection.find().toArray();
      res.status(200).send(allpet);
    });
    app.post("/adoption_requests", async (req, res) => {
      const info = req.body;
      const result = await petAdoptionRequestCollection.insertOne(info);
      res.status(201).send(result);
    });
    app.patch(
      "/makeAdmin/:id/role",
      verifyJWT,
      verifyAdmin,
      async (req, res) => {
        const { id } = req.params;
        const { role } = req.body;
        if (!["admin", "user"].includes(role)) {
          return res.status(400).send({ message: "invalid role" });
        }
        const filter = {
          _id: new ObjectId(id),
        };
        const updateUserDoc = {
          $set: {
            role: role,
          },
        };
        const resUser = await userCollection.updateOne(filter, updateUserDoc);
        res.send(resUser);
      }
    );
    app.patch("/update_status/:id", async (req, res) => {
      const { id } = req.params;
      const { action, petId } = req.body;

      const requestFilter = {
        _id: new ObjectId(id),
      };

      const petFilter = {
        _id: new ObjectId(petId),
      };

      const updateDoc = {
        $set: {
          status: action,
        },
      };

      const updateDoc_pet = {
        $set: {
          adopted: action === "accepted",
        },
      };

      try {
        if (action === "Accept") {
          const result = await petAdoptionRequestCollection.updateOne(
            requestFilter,
            updateDoc
          );
          await petCollection.updateOne(petFilter, updateDoc_pet);
          res.send(result);
        } else {
          const result = await petAdoptionRequestCollection.updateOne(
            requestFilter,
            updateDoc
          );
          await petCollection.updateOne(petFilter, updateDoc_pet);
          res.send(result);
        }
      } catch (error) {
        console.error("Update failed:", error);
        res.status(500).json({ error: "Internal Server Error" });
      }
    });

    app.get("/applied_pet", async (req, res) => {
      const email = req.query.email;
      const filter = {
        petOwner: email,
      };
      const requestpet = await petAdoptionRequestCollection
        .find(filter)
        .toArray();
      res.status(200).send(requestpet);
    });

    // Send a ping to confirm a successful connection
    // await client.db("admin").command({ ping: 1 });
    // console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
  }
}
run().catch(console.dir);

app.listen(port, () => {
  console.log(`this is server link http://localhost:${port}`);
});
