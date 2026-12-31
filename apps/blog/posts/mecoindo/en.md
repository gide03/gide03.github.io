---
title: Five years at PT Mecoindo (Itron)
date: 2026-12-31
summary: From 2020 to 2025 I worked at PT Mecoindo, the Itron company in Indonesia, around electricity meters and how to test them. A short story of the work and the people.
stack: Python, OpenCV, TensorFlow
---

From 2020 to 2025 I worked at **PT Mecoindo**, the **Itron** company in Indonesia. That is where I got to know the electricity meter: a device in almost every home that few people ever think about.

![My employee card](badge-tall.jpg)
![At the Research & Development room](rnd-tall.jpg)

## From robots to electricity meters

Before that I built [soccer robots at university](../soccer-robots/). A meter seems far from a robot, but a lot came along with me: electronics, programming, and cameras that have to understand what they see.

## The test station

The work I most want to tell about is the **test station**, a machine that tests meter firmware automatically. I built its test system from scratch, and it has a post of its own: [bringing a test station for electricity meters to life](../test-station/).

One part of it is a camera that reads the LCD of the meter. This video is from October 2023:

![Letters scroll over the LCD of a meter. The red boxes are the letters it found, and the blue letters are what it read](ocr.mp4)

It works in two steps. OpenCV separates the letters from the background and finds a box around each one. Then a TensorFlow model guesses which letter is in each box. At university my vision used only color filters; here I started to use a neural network.

## The people

What I remember most is not the machines but the people. These are my last photos with my friends there.

![Together in front of the office](team-outside-wide.jpg)
![In the testing area. On the right, meters mounted on a rack](team-lab-wide.jpg)

Thank you for everything, my friends.
